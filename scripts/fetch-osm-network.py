#!/usr/bin/env python3
"""Fetch OSM road and explicitly mapped sidewalk geometry for the three districts.

Block polygons are derived by polygonising OSM street centre-lines. They are
useful for block selection but are not surveyed municipal façade boundaries.
Sidewalk geometry is included only where OSM maps an explicit sidewalk way;
this script never invents pavement widths or offsets.
"""
from __future__ import annotations

import argparse
import collections
import gzip
import hashlib
import json
import os
import time
from datetime import datetime, timezone

import requests
from pyproj import Transformer
from shapely import unary_union
from shapely.geometry import LineString, MultiLineString, Polygon, MultiPolygon, GeometryCollection, mapping, shape
from shapely.ops import polygonize, transform
from shapely.strtree import STRtree


OVERPASS_ENDPOINTS = [
    "https://overpass.private.coffee/api/interpreter",
    "https://ovp.dresel.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
    "https://maps.vk.com/osm/tools/overpass/api/interpreter",
]
ROAD_TYPES = {
    "motorway", "trunk", "primary", "secondary", "tertiary",
    "unclassified", "residential", "living_street", "service",
    "pedestrian", "road", "busway",
}
TARGET_NAMES = {
    "08": "L'Antiga Esquerra de l'Eixample",
    "09": "La Nova Esquerra de l'Eixample",
    "10": "Sant Antoni",
}


def line_parts(geometry):
    if geometry.is_empty:
        return []
    if isinstance(geometry, LineString):
        return [geometry]
    if isinstance(geometry, MultiLineString):
        return list(geometry.geoms)
    if isinstance(geometry, GeometryCollection):
        return [part for item in geometry.geoms for part in line_parts(item)]
    return []


def polygon_parts(geometry):
    if geometry.is_empty:
        return []
    if isinstance(geometry, Polygon):
        return [geometry]
    if isinstance(geometry, MultiPolygon):
        return list(geometry.geoms)
    if isinstance(geometry, GeometryCollection):
        return [part for item in geometry.geoms for part in polygon_parts(item)]
    return []


def project_geometry(geometry, transformer):
    return transform(lambda x, y, z=None: transformer.transform(x, y), geometry)


def overpass_query(bounds):
    west, south, east, north = bounds
    return f"""
[out:json][timeout:180];
way["highway"]({south:.7f},{west:.7f},{north:.7f},{east:.7f});
out body geom;
"""


def fetch_overpass(query):
    headers = {
        "User-Agent": "SunnyWalkEixample/1.0 (district street and sidewalk mapping)",
        "Accept": "application/json",
    }
    errors = []
    for endpoint in OVERPASS_ENDPOINTS:
        try:
            response = requests.post(
                endpoint, data={"data": query}, headers=headers, timeout=(30, 240)
            )
            if response.status_code >= 500 or "json" not in response.headers.get("content-type", "").lower():
                response = requests.get(
                    endpoint, params={"data": query}, headers=headers, timeout=(30, 240)
                )
            response.raise_for_status()
            if "json" not in response.headers.get("content-type", "").lower():
                raise RuntimeError(
                    f"Endpoint returned non-JSON content: {response.headers.get('content-type')}; "
                    f"body starts {response.text[:120]!r}"
                )
            payload = response.json()
            if payload.get("elements") is None:
                raise RuntimeError("Overpass response has no elements array.")
            return payload, endpoint
        except Exception as error:
            errors.append(f"{endpoint}: {error}")
            print(f"Overpass endpoint failed: {endpoint}: {error}", flush=True)
    raise RuntimeError("All Overpass endpoints failed: " + " | ".join(errors))


def write_gzip_geojson(path, name, features):
    collection = {"type": "FeatureCollection", "name": name, "features": features}
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as raw:
        with gzip.GzipFile(fileobj=raw, mode="wb", compresslevel=9, mtime=0) as compressed:
            compressed.write(
                json.dumps(collection, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
            )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--boundary", default="public/data/neighbourhoods.geojson")
    parser.add_argument("--output-dir", default="public/data/osm")
    args = parser.parse_args()

    with open(args.boundary, encoding="utf-8") as handle:
        boundary_data = json.load(handle)

    boundaries = {}
    for feature in boundary_data["features"]:
        code = str(feature["properties"]["neighbourhoodCode"])
        if code in TARGET_NAMES:
            boundaries[code] = shape(feature["geometry"])
    if set(boundaries) != set(TARGET_NAMES):
        raise RuntimeError("The three expected neighbourhood boundary features are not present.")

    all_boundary = unary_union(list(boundaries.values()))
    query = overpass_query(all_boundary.bounds)
    payload, endpoint = fetch_overpass(query)
    print(f"Overpass endpoint: {endpoint}; returned ways: {len(payload['elements'])}", flush=True)

    to_metric = Transformer.from_crs("EPSG:4326", "EPSG:25831", always_xy=True)
    to_wgs84 = Transformer.from_crs("EPSG:25831", "EPSG:4326", always_xy=True)

    roads = {code: [] for code in TARGET_NAMES}
    sidewalks_raw = {code: [] for code in TARGET_NAMES}
    counts = collections.Counter()
    road_tags = collections.Counter()

    for element in payload["elements"]:
        if element.get("type") != "way":
            continue
        tags = element.get("tags", {})
        highway = tags.get("highway")
        if not highway:
            continue
        coordinates = [
            (float(point["lon"]), float(point["lat"]))
            for point in element.get("geometry", [])
            if "lon" in point and "lat" in point
        ]
        if len(coordinates) < 2:
            continue
        try:
            source_line = LineString(coordinates)
        except Exception:
            continue
        if source_line.is_empty or source_line.length == 0:
            continue

        is_sidewalk = tags.get("footway") == "sidewalk"
        if is_sidewalk:
            counts["osm_sidewalk_ways_returned"] += 1
        elif highway in ROAD_TYPES:
            counts["osm_road_ways_returned"] += 1
        else:
            continue

        for code, boundary in boundaries.items():
            clipped = source_line.intersection(boundary)
            for segment in line_parts(clipped):
                if segment.length < 0.000005:
                    continue
                props = {
                    "osm_id": int(element["id"]),
                    "name": tags.get("name"),
                    "ref": tags.get("ref"),
                    "highway": highway,
                    "neighbourhood_code": code,
                    "source": "OpenStreetMap",
                }
                if is_sidewalk:
                    props.update({
                        "footway": tags.get("footway"),
                        "surface": tags.get("surface"),
                        "width_tag": tags.get("width"),
                        "side_relative_to_road_way": "unassigned",
                        "road_osm_id": None,
                    })
                    sidewalks_raw[code].append((props, segment))
                else:
                    props.update({
                        "sidewalk_tag": tags.get("sidewalk"),
                        "sidewalk_left_tag": tags.get("sidewalk:left"),
                        "sidewalk_right_tag": tags.get("sidewalk:right"),
                        "width_tag": tags.get("width"),
                        "lanes_tag": tags.get("lanes"),
                        "surface": tags.get("surface"),
                        "lit": tags.get("lit"),
                        "oneway": tags.get("oneway"),
                    })
                    roads[code].append((props, segment))
                    if tags.get("sidewalk") or tags.get("sidewalk:left") or tags.get("sidewalk:right"):
                        road_tags["roads_with_sidewalk_tags"] += 1

    report = {
        "source": "OpenStreetMap",
        "licence": "Open Database License (ODbL) 1.0",
        "attribution": "© OpenStreetMap contributors",
        "retrieved_utc": datetime.now(timezone.utc).isoformat(),
        "overpass_endpoint": endpoint,
        "query_scope": "ways tagged highway within the combined bounding box, clipped to the three provisional neighbourhood boundaries",
        "neighbourhoods": {},
        "limitations": [
            "Sidewalk geometry is exported only for ways explicitly tagged footway=sidewalk in OpenStreetMap.",
            "A road's sidewalk=yes/both/left/right tag records mapped presence but is not a sidewalk polygon or centre-line.",
            "No pavement width or offset is invented where the source does not provide it.",
            "Block polygons are derived from OSM street centre-lines and neighbourhood boundaries; they are not surveyed municipal façade/block polygons.",
            "Neighbourhood boundaries currently use the provisional boundary GeoJSON already in this repository.",
        ],
    }

    for code, boundary in boundaries.items():
        road_features = []
        road_metric_lines = []
        road_ids = []
        for props, segment in roads[code]:
            metric = project_geometry(segment, to_metric)
            for line in line_parts(metric):
                if line.length > 1:
                    road_metric_lines.append(line)
                    road_ids.append(props["osm_id"])
            road_features.append({
                "type": "Feature",
                "id": f"way-{props['osm_id']}-{code}",
                "properties": props,
                "geometry": mapping(segment),
            })

        sidewalk_features = []
        if road_metric_lines:
            tree = STRtree(road_metric_lines)
            for props, segment in sidewalks_raw[code]:
                metric_sidewalk = project_geometry(segment, to_metric)
                side = "unassigned"
                road_id = None
                for sidewalk_line in line_parts(metric_sidewalk):
                    midpoint = sidewalk_line.interpolate(0.5, normalized=True)
                    index = int(tree.nearest(midpoint))
                    road_line = road_metric_lines[index]
                    distance = road_line.distance(midpoint)
                    if distance <= 30 and road_line.length > 2:
                        distance_along = road_line.project(midpoint)
                        nearest = road_line.interpolate(distance_along)
                        before = road_line.interpolate(max(0.0, distance_along - 1.0))
                        after = road_line.interpolate(min(road_line.length, distance_along + 1.0))
                        dx, dy = after.x - before.x, after.y - before.y
                        cross = dx * (midpoint.y - nearest.y) - dy * (midpoint.x - nearest.x)
                        if abs(cross) > 0.01:
                            side = "left" if cross > 0 else "right"
                            road_id = road_ids[index]
                        break
                props = dict(props)
                props["side_relative_to_road_way"] = side
                props["road_osm_id"] = road_id
                sidewalk_features.append({
                    "type": "Feature",
                    "id": f"sidewalk-{props['osm_id']}-{code}",
                    "properties": props,
                    "geometry": mapping(segment),
                })

        boundary_metric = project_geometry(boundary, to_metric)
        block_features = []
        network_lines = list(road_metric_lines) + [boundary_metric.boundary]
        if road_metric_lines:
            noded_network = unary_union(network_lines)
            candidate_blocks = list(polygonize(noded_network))
        else:
            candidate_blocks = []

        for polygon in candidate_blocks:
            if polygon.is_empty or not boundary_metric.covers(polygon.representative_point()):
                continue
            clipped = polygon.intersection(boundary_metric)
            for part in polygon_parts(clipped):
                area = part.area
                if area < 100 or area > 30000:
                    continue
                centroid = part.centroid
                block_hash = hashlib.sha1(
                    f"{centroid.x:.2f},{centroid.y:.2f},{area:.1f}".encode("utf-8")
                ).hexdigest()[:12]
                wgs84 = project_geometry(part, to_wgs84)
                block_features.append({
                    "type": "Feature",
                    "id": block_hash,
                    "properties": {
                        "block_id": block_hash,
                        "neighbourhood_code": code,
                        "area_m2": round(area, 1),
                        "boundary_method": "polygonized OSM street centre-lines",
                        "source": "OpenStreetMap-derived",
                    },
                    "geometry": mapping(wgs84),
                })

        road_features.sort(key=lambda item: (item["properties"]["name"] or "", item["properties"]["osm_id"]))
        sidewalk_features.sort(key=lambda item: (item["properties"]["name"] or "", item["properties"]["osm_id"]))
        block_features.sort(key=lambda item: item["id"])

        write_gzip_geojson(
            os.path.join(args.output_dir, f"roads_{code}.geojson.gz"),
            f"OSM street centre-lines {code}", road_features,
        )
        write_gzip_geojson(
            os.path.join(args.output_dir, f"sidewalks_{code}.geojson.gz"),
            f"OSM explicitly mapped sidewalk ways {code}", sidewalk_features,
        )
        write_gzip_geojson(
            os.path.join(args.output_dir, f"blocks_derived_{code}.geojson.gz"),
            f"Derived OSM street-centreline blocks {code}", block_features,
        )

        report["neighbourhoods"][code] = {
            "name": TARGET_NAMES[code],
            "road_segments": len(road_features),
            "roads_with_sidewalk_tags": sum(
                1 for feature in road_features
                if feature["properties"]["sidewalk_tag"]
                or feature["properties"]["sidewalk_left_tag"]
                or feature["properties"]["sidewalk_right_tag"]
            ),
            "explicit_sidewalk_segments": len(sidewalk_features),
            "sidewalk_left_of_osm_way": sum(
                1 for feature in sidewalk_features
                if feature["properties"]["side_relative_to_road_way"] == "left"
            ),
            "sidewalk_right_of_osm_way": sum(
                1 for feature in sidewalk_features
                if feature["properties"]["side_relative_to_road_way"] == "right"
            ),
            "derived_block_polygons": len(block_features),
        }

    report_path = os.path.join(args.output_dir, "manifest.json")
    os.makedirs(args.output_dir, exist_ok=True)
    with open(report_path, "w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2, ensure_ascii=False)
    print(json.dumps(report, indent=2, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
