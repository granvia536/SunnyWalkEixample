#!/usr/bin/env python3
"""Extract Barcelona 3D building mesh components for neighbourhoods 08, 09 and 10.

Input: Ciutat_Model_Edificacions_3D.slpk (I3S 1.10 Scene Layer Package).
Output: one gzipped GeoJSON FeatureCollection per neighbourhood, plus manifest.json.

The SLPK stores horizontal coordinates in EPSG:3857 and heights in metres
referenced to Alicante (gravity-related vertical CRS). Each output feature is
one source mesh component/object, not a cadastral building aggregation.
"""
from __future__ import annotations

import argparse
import collections
import gzip
import json
import math
import os
import struct
import time
import zipfile

import numpy as np
from pyproj import Transformer
from shapely import union_all
from shapely.geometry import MultiPoint, Polygon, mapping
from shapely.ops import transform


TARGETS = {
    "08": "L'Antiga Esquerra de l'Eixample",
    "09": "La Nova Esquerra de l'Eixample",
    "10": "Sant Antoni",
}


def read_json_gz(archive: zipfile.ZipFile, path: str) -> dict:
    return json.loads(gzip.decompress(archive.read(path)))


def read_strings(archive: zipfile.ZipFile, node_id: str, field: int) -> list[str]:
    data = gzip.decompress(archive.read(f"nodes/{node_id}/attributes/f_{field}/0.bin.gz"))
    count, total_bytes = struct.unpack_from("<II", data, 0)
    lengths = np.frombuffer(data, dtype="<u4", count=count, offset=8)
    raw = data[8 + 4 * count:8 + 4 * count + total_bytes]
    values, offset = [], 0
    for length in lengths:
        length = int(length)
        values.append(raw[offset:offset + length].decode("utf-8", "replace").rstrip("\\x00"))
        offset += length
    return values


def read_f64(archive: zipfile.ZipFile, node_id: str, field: int) -> np.ndarray:
    data = gzip.decompress(archive.read(f"nodes/{node_id}/attributes/f_{field}/0.bin.gz"))
    count = struct.unpack_from("<I", data, 0)[0]
    return np.frombuffer(data, dtype="<f8", count=count, offset=8)


def read_u32(archive: zipfile.ZipFile, node_id: str, field: int) -> np.ndarray:
    data = gzip.decompress(archive.read(f"nodes/{node_id}/attributes/f_{field}/0.bin.gz"))
    count = struct.unpack_from("<I", data, 0)[0]
    return np.frombuffer(data, dtype="<u4", count=count, offset=4)


def extract(slpk_path: str, output_dir: str) -> dict:
    os.makedirs(output_dir, exist_ok=True)
    archive = zipfile.ZipFile(slpk_path)
    root = read_json_gz(archive, "nodes/root/3dNodeIndexDocument.json.gz")
    stack = [("root", root)]
    nodes = []

    while stack:
        node_id, document = stack.pop()
        nodes.append((node_id, document))
        for child in document.get("children", []):
            child_id = str(child["id"])
            try:
                child_document = read_json_gz(
                    archive, f"nodes/{child_id}/3dNodeIndexDocument.json.gz"
                )
            except KeyError:
                continue
            stack.append((child_id, child_document))

    leaf_nodes = [
        (node_id, document)
        for node_id, document in nodes
        if not document.get("children") and document.get("featureData")
    ]
    transformer = Transformer.from_crs("EPSG:3857", "EPSG:4326", always_xy=True)
    output = {code: [] for code in TARGETS}
    skipped = collections.Counter()
    target_node_count = 0
    started = time.time()

    for visited, (node_id, document) in enumerate(leaf_nodes, 1):
        try:
            neighbourhoods = read_strings(archive, node_id, 4)
            selected = [value in TARGETS for value in neighbourhoods]
            if not any(selected):
                continue
            target_node_count += 1

            feature_document = read_json_gz(
                archive, f"nodes/{node_id}/features/0.json.gz"
            )
            source_features = feature_document["featureData"]
            z_min_values = read_f64(archive, node_id, 5)
            z_max_values = read_f64(archive, node_id, 6)
            object_ids = read_u32(archive, node_id, 7)

            if not (
                len(source_features) == len(neighbourhoods)
                == len(z_min_values) == len(z_max_values) == len(object_ids)
            ):
                skipped["attribute_count_mismatch"] += 1
                continue

            position_schema = feature_document["geometryData"][0]["params"][
                "vertexAttributes"
            ]["position"]
            geometry_bytes = gzip.decompress(
                archive.read(f"nodes/{node_id}/geometries/0.bin.gz")
            )
            vertices = np.frombuffer(
                geometry_bytes,
                dtype="<f4",
                count=position_schema["count"] * 3,
                offset=position_schema["byteOffset"],
            ).reshape((-1, 3))

            node_level = int(document.get("level", 0))
            for index, feature in enumerate(source_features):
                code = neighbourhoods[index]
                if code not in TARGETS:
                    continue

                z_min = float(z_min_values[index])
                z_max = float(z_max_values[index])
                height = z_max - z_min
                if not (
                    math.isfinite(z_min) and math.isfinite(z_max)
                    and 1.5 <= height <= 250
                ):
                    skipped["invalid_height"] += 1
                    continue

                geometries = feature.get("geometries") or []
                if not geometries:
                    skipped["missing_geometry_reference"] += 1
                    continue

                face_range = geometries[0].get("params", {}).get("faceRange")
                if not face_range or len(face_range) != 2:
                    skipped["missing_face_range"] += 1
                    continue

                # I3S faceRange is [start, end], not [start, count].
                face_start, face_end = map(int, face_range)
                if face_start < 0 or face_end < face_start:
                    skipped["invalid_face_range"] += 1
                    continue
                triangle_vertices = vertices[face_start * 3:face_end * 3]
                if len(triangle_vertices) != (face_end - face_start) * 3:
                    skipped["face_range_out_of_bounds"] += 1
                    continue

                triangles = triangle_vertices.reshape((-1, 3, 3))
                lowest_z = float(np.min(triangles[:, :, 2]))
                ground_mask = (
                    np.max(np.abs(triangles[:, :, 2] - lowest_z), axis=1) <= 0.12
                )
                ground_triangles = triangles[ground_mask, :, :2]
                if len(ground_triangles) == 0:
                    skipped["no_ground_triangles"] += 1
                    continue

                anchor = np.asarray(feature.get("position", [0, 0]), dtype=float)
                translated_triangles = ground_triangles + anchor
                polygons = []
                for triangle in translated_triangles:
                    polygon = Polygon(triangle)
                    if polygon.is_valid and polygon.area > 0.02:
                        polygons.append(polygon)

                footprint = (
                    union_all(polygons)
                    if polygons else MultiPoint(translated_triangles.reshape(-1, 2)).convex_hull
                )
                if footprint.is_empty or footprint.area < 3:
                    skipped["tiny_or_empty_footprint"] += 1
                    continue

                footprint = footprint.simplify(0.10, preserve_topology=True)
                footprint_wgs84 = transform(
                    lambda x, y, z=None: transformer.transform(x, y), footprint
                )

                object_id = int(object_ids[index])
                output[code].append({
                    "type": "Feature",
                    "id": str(object_id),
                    "properties": {
                        "objectid": object_id,
                        "neighbourhood_code": code,
                        "height_m": round(height, 3),
                        "base_elevation_m": round(z_min, 3),
                        "top_elevation_m": round(z_max, 3),
                        "source_node_level": node_level,
                        "height_source": "Ajuntament de Barcelona 3D building model (source SLPK)",
                    },
                    "geometry": mapping(footprint_wgs84),
                })
        except Exception as error:
            skipped["node_errors"] += 1
            print(f"NODE_ERROR {node_id}: {error}", flush=True)

        if visited % 100 == 0:
            print(
                f"Visited {visited}/{len(leaf_nodes)} leaf nodes; "
                f"target nodes {target_node_count}; elapsed {time.time() - started:.1f}s",
                flush=True,
            )

    manifest = {
        "source_file": os.path.basename(slpk_path),
        "source_publisher": "Ajuntament de Barcelona (dataset attribution)",
        "source_year": 2026,
        "source_crs": "EPSG:3857",
        "source_vertical_reference": "Alicante (gravity-related height)",
        "source_height_unit": "metres",
        "feature_definition": "One source 3D mesh object/component per feature; not a cadastral building aggregation.",
        "footprint_method": "Union of lowest-level triangles in each 3D mesh feature; transformed from EPSG:3857 to WGS84.",
        "neighbourhood_codes": TARGETS,
        "target_nodes": target_node_count,
        "feature_counts": {},
        "skipped": dict(skipped),
    }

    for code, features in output.items():
        features.sort(key=lambda item: item["properties"]["objectid"])
        heights = [item["properties"]["height_m"] for item in features]
        collection = {
            "type": "FeatureCollection",
            "name": f"Barcelona 3D building mesh objects - neighbourhood {code}",
            "features": features,
        }
        output_path = os.path.join(output_dir, f"buildings_{code}.geojson.gz")
        with open(output_path, "wb") as raw:
            with gzip.GzipFile(fileobj=raw, mode="wb", compresslevel=9, mtime=0) as compressed:
                compressed.write(
                    json.dumps(collection, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
                )
        manifest["feature_counts"][code] = {
            "features": len(features),
            "min_height_m": round(min(heights), 3) if heights else None,
            "median_height_m": round(float(np.median(heights)), 3) if heights else None,
            "max_height_m": round(max(heights), 3) if heights else None,
            "compressed_bytes": os.path.getsize(output_path),
        }

    manifest_path = os.path.join(output_dir, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=2, ensure_ascii=False)
    print(json.dumps(manifest, indent=2, ensure_ascii=False), flush=True)
    print(f"Extraction completed in {time.time() - started:.1f}s", flush=True)
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("slpk", help="Path to Ciutat_Model_Edificacions_3D.slpk")
    parser.add_argument("--output-dir", default="public/data/buildings")
    args = parser.parse_args()
    extract(args.slpk, args.output_dir)


if __name__ == "__main__":
    main()
