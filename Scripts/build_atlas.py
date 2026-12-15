"""
Compile the L1 Neuron Atlas web viewer data.

Reads full-resolution Diff and SU skeletons from L1_Skeletons and the
Level 1 / Level 2 compartment meshes from L1_Compartment-Atlas, transforms
everything into PK_L1CNSsym space, and writes compact binary files plus JSON
manifests under docs/data/ for the static GitHub Pages viewer.

No geometry is resampled or decimated - every skeleton node and every mesh
triangle is kept. Coordinates are written in microns as float32.

"""
import os
import sys
import json
import glob
import shutil
from collections import Counter

import numpy as np
import pandas as pd
import trimesh

import navis
import flybrains


#------------------------------------------------------------------------------
PROJECTS_HOME   = os.environ["PROJECTS_HOME"]
SKELETON_DIR    = f"{PROJECTS_HOME}/L1_Skeletons/Skeletons"
TRACT_DIR       = f"{SKELETON_DIR}/Diff_Tracts"
COMPARTMENT_DIR = f"{PROJECTS_HOME}/L1_Compartment-Atlas"
OUTPUT_DIR      = f"{PROJECTS_HOME}/L1_Neuron-Atlas/docs/data"

CATEGORIES      = ["Diff", "SU"]
HEMISPHERES     = ["Left", "Right"]
SOURCE_SPACE    = "PK_L1CNS"
TARGET_SPACE    = "PK_L1CNSsym"
NM_TO_UM        = 1e-3

# Custom Palette Courtesy Sasha Trubetskoy
PALETTE = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4",
           "#42d4f4", "#f032e6", "#bfef45", "#fabed4", "#469990",
           "#dcbeff", "#9A6324", "#800000", "#aaffc3", "#808000",
           "#ffd8b1", "#000075", "#a9a9a9"]

# Level 1 compartment -> nested Level 2 sub-compartments
CB = "Central-Brain_Compartments"
VS = "Ventral-Nerve-Cord/Segments/Individual-Segments"

COMPARTMENT_TREE = [
    ("AL",        f"{CB}/AL",  []),
    ("LAL",       f"{CB}/LAL", ["LALcd", "LALcv", "LALld", "LALlv", "LALm"]),
    ("SLP",       f"{CB}/SLP", ["LH", "SLPcc", "SLPl", "SLPpd", "SLPpv"]),
    ("SMP",       f"{CB}/SMP", ["SMPal", "SMPc"]),
    ("VLP",       f"{CB}/VLP", ["VLPl", "VLPm"]),
    ("VMC",       f"{CB}/VMC", ["VMCc", "VMCl", "VMCm", "VMCpd", "VMCpv"]),
    ("MB-sansCA", f"{CB}/MB",  ["MB-IP", "MB-IT", "MB-IVL", "MB-LA", "MB-LP",
                                "MB-LT", "MB-LVL", "MB-SHA", "MB-UT", "MB-UVL"]),
    ("MB-CA",     f"{CB}/MB",  []),
    ("MB-ACA",    f"{CB}/MB",  []),
    ("TR",        f"{CB}/TR",  ["TRdl", "TRdm", "TRint", "TRv"]),
    ("IPA",       f"{CB}/IP",  []),
    ("IPP",       f"{CB}/IP",  []),
    ("IPLM",      f"{CB}/IP",  []),
    ("LON",       f"{CB}/LON", []),
    ("SEZneu",    "Ventral-Nerve-Cord/Segments/Segment-Sets", ["MXneu", "LBneu"]),
    ("VNCneu",    "Ventral-Nerve-Cord",
                  ["T1neu", "T2neu", "T3neu", "A1neu", "A2neu", "A3neu",
                   "A4neu", "A5neu", "A6neu", "A7neu", "A8neu", "A9neu"]),
]

# Whole-brain context meshes, already in symmetrized space
CONTEXT_MESHES = [
    ("brain",    "CNS",      flybrains.PK_L1CNSsym),
    ("neuropil", "Neuropil", flybrains.PK_L1CBNeuropilsym),
]

CHILD_FOLDER = {"MXneu": VS, "LBneu": VS}
CHILD_FOLDER.update({f"{s}neu": VS for s in ["T1", "T2", "T3"] + [f"A{i}" for i in range(1, 10)]})


#------------------------------------------------------------------------------
def symmetrize(points_nm):
    """Transform native L1 coordinates (nm) to PK_L1CNSsym, returned in microns."""
    out = navis.xform_brain(np.asarray(points_nm, dtype = np.float64),
                            source = SOURCE_SPACE,
                            target = TARGET_SPACE)

    return (out * NM_TO_UM).astype(np.float32)


def write_mesh(mesh, path):
    """Write a mesh as [float32 vertices | uint32 faces] and return its counts."""
    verts = symmetrize(mesh.vertices)
    faces = np.asarray(mesh.faces, dtype = np.uint32)

    with open(path, "wb") as fh:
        fh.write(verts.tobytes())
        fh.write(faces.tobytes())

    return {"nv": int(len(verts)), "nf": int(len(faces))}


#------------------------------------------------------------------------------
def build_compartments():
    """Convert every Level 1 / Level 2 STL (both hemispheres) to binary meshes."""
    mesh_dir = f"{OUTPUT_DIR}/meshes"
    os.makedirs(mesh_dir, exist_ok = True)

    def entry(name, folder, level):
        sides = {}
        for hemi in HEMISPHERES:
            stl  = f"{COMPARTMENT_DIR}/{folder}/{name}_{hemi}.stl"
            mesh = trimesh.load_mesh(stl)
            info = write_mesh(mesh, f"{mesh_dir}/{name}_{hemi}.bin")
            info["file"] = f"meshes/{name}_{hemi}.bin"
            sides[hemi]  = info
        return {"id": name, "level": level, "sides": sides}

    tree = []
    for name, folder, children in COMPARTMENT_TREE:
        node = entry(name, folder, 1)
        node["children"] = [entry(child, CHILD_FOLDER.get(child, folder), 2)
                            for child in children]
        tree.append(node)
        print(f"Compartment {name} (+{len(children)})")

    return tree


def build_context_meshes():
    """Write the symmetrized brain and neuropil template meshes."""
    mesh_dir = f"{OUTPUT_DIR}/meshes"
    os.makedirs(mesh_dir, exist_ok = True)

    context = {}
    for key, name, template in CONTEXT_MESHES:
        mesh  = template.mesh
        verts = (np.asarray(mesh.vertices) * NM_TO_UM).astype(np.float32)
        faces = np.asarray(mesh.faces, dtype = np.uint32)
        with open(f"{mesh_dir}/{name}.bin", "wb") as fh:
            fh.write(verts.tobytes())
            fh.write(faces.tobytes())

        context[key] = {"file": f"meshes/{name}.bin", "nv": int(len(verts)), "nf": int(len(faces)),
                        "center": verts.mean(axis = 0).round(3).tolist(),
                        "min": verts.min(axis = 0).round(3).tolist(),
                        "max": verts.max(axis = 0).round(3).tolist()}

    return context


#------------------------------------------------------------------------------
def read_meta(path):
    """Read the '# Meta:' header of an L1 navis SWC."""
    with open(path) as fh:
        for line in fh:
            if not line.startswith("#"):
                break
            if line.startswith("# Meta:"):
                return json.loads(line[len("# Meta:"):])

    return {}


def read_swc(path):
    """Read an L1 navis SWC into (meta, node table)."""
    meta  = read_meta(path)
    nodes = pd.read_csv(path, sep = r"\s+", comment = "#", header = None,
                        names = ["node_id", "label", "x", "y", "z", "radius", "parent_id"])

    return meta, nodes


def parent_index(nodes):
    """Map each node's parent_id to its row index (-1 for the root)."""
    ids   = nodes.node_id.values
    order = np.argsort(ids)
    idx   = np.searchsorted(ids, nodes.parent_id.values, sorter = order)
    idx   = np.clip(idx, 0, len(ids) - 1)

    return np.where(nodes.parent_id.values < 0, -1, order[idx]).astype(np.int32)


def parse_cluster(value):
    """Return the integer cluster index from '7', '07' or 's03', else None."""
    value = str(value).lstrip("s")

    return int(value) if value.isdigit() else None


def clean(value):
    """Map empty / nan metadata to 'NA'."""
    return "NA" if value in (None, "", "nan") else str(value)


def parse_instance(value):
    """Return the left-right pair letter of an instance, else None."""
    value = clean(value)

    return None if value == "NA" else value


#------------------------------------------------------------------------------
def build_groups(name, neurons):
    """
    Label the type, instance and class groups of one lineage.

    Types are labelled Lineage_Cluster_Acronym. Instances, the left-right pairs
    within a type, add the pair letter to the cluster (Lineage_03a_Acronym), as
    in L1_Neuron-Typing; neurons without a pair keep the type label. Classes
    are the Diff acronyms ordered by their lowest cluster.

    """
    types     = {}
    instances = {}
    for cat in CATEGORIES:
        members = [n for n in neurons if n["category"] == cat]
        prefix  = "" if cat == "Diff" else "s"
        acronym = {}
        for cluster in {n["cluster"] for n in members}:
            acr = Counter(n["acronym"] for n in members
                          if n["cluster"] == cluster and n["acronym"] != "NA").most_common(1)
            acronym[cluster] = acr[0][0] if acr else "NA"

        def label(cluster, letter = None):
            tag = "NA" if cluster is None else f"{prefix}{cluster:02d}{letter or ''}"
            return f"{name}_{tag}" if cat == "SU" else f"{name}_{tag}_{acronym[cluster]}"

        clusters   = sorted(acronym, key = lambda c: (c is None, c or 0))
        types[cat] = [{"cluster": c, "label": label(c),
                       "acronyms": sorted({n["acronym"] for n in members if n["cluster"] == c})}
                      for c in clusters]

        # Pair letters in order, unpaired neurons of a type last
        pairs          = {(n["cluster"], n["instance"]) for n in members}
        instances[cat] = [{"cluster": c, "instance": i, "label": label(c, i)}
                          for c, i in sorted(pairs, key = lambda p: (p[0] is None, p[0] or 0,
                                                                     p[1] is None, p[1] or ""))]

    first = {}
    for n in (n for n in neurons if n["category"] == "Diff"):
        c = n["cluster"] if n["cluster"] is not None else 999
        first[n["acronym"]] = min(first.get(n["acronym"], 999), c)
    classes = sorted(first, key = lambda a: (a == "NA", first[a], a))

    return {"types": types, "instances": instances, "classes": classes}


#------------------------------------------------------------------------------
def build_lineage(key):
    """Compile every Diff + SU skeleton in one lineage folder."""
    out_dir = f"{OUTPUT_DIR}/lineages/{key}"
    os.makedirs(out_dir, exist_ok = True)

    neurons = []
    files   = {}
    name    = None

    for cat in CATEGORIES:
        for hemi in HEMISPHERES:
            swcs = sorted(glob.glob(f"{SKELETON_DIR}/{cat}_Skeletons/{key}/{hemi}/*.swc"))
            if not swcs:
                continue

            positions = []
            parents   = []
            offset    = 0

            for swc in swcs:
                meta, nodes = read_swc(swc)
                name        = meta["lineage"]

                parent = parent_index(nodes)
                xyz    = symmetrize(nodes[["x", "y", "z"]].values)
                soma = nodes.index[nodes.label == 1]
                if len(soma):
                    s    = soma[0]
                    soma = xyz[s].round(3).tolist() + [round(float(nodes.radius[s]) * NM_TO_UM, 3)]
                else:
                    soma = None

                neurons.append({
                    "id":          int(meta["id"]),
                    "category":    cat,
                    "hemisphere":  hemi,
                    "cluster":     parse_cluster(meta.get("cluster")),
                    "cluster_raw": clean(meta.get("cluster")),
                    "instance":    parse_instance(meta.get("instance")),
                    "acronym":     clean(meta.get("acronym")),
                    "identifier":  clean(meta.get("identifier")),
                    "name":        meta.get("name", meta["id"]),
                    "file":        f"{cat}_{hemi}",
                    "offset":      offset,
                    "n":           int(len(xyz)),
                    "soma":        soma,
                })

                positions.append(xyz)
                parents.append(parent)
                offset += len(xyz)

            with open(f"{out_dir}/{cat}_{hemi}.bin", "wb") as fh:
                fh.write(np.concatenate(positions).tobytes())
                fh.write(np.concatenate(parents).tobytes())

            files[f"{cat}_{hemi}"] = {"path": f"lineages/{key}/{cat}_{hemi}.bin",
                                      "nodes": int(offset)}

    info = {"name": name, "key": key, "files": files,
            **build_groups(name, neurons), "neurons": neurons}

    build_tracts(info)

    with open(f"{OUTPUT_DIR}/lineages/{key}.json", "w") as fh:
        json.dump(info, fh, separators = (",", ":"))

    counts = {f: sum(1 for n in neurons if n["file"] == f) for f in files}

    return {"name": name, "key": key, "counts": counts}


#------------------------------------------------------------------------------
def build_tracts(info):
    """
    Add the pruned Diff lineage tracts to a lineage's info dict.

    Tracts share bodyIds with the full skeletons, so each one is attached to
    its Diff neuron as (tract_file, tract_offset, tract_n). Each hemisphere is
    symmetrized in a single transform call.

    """
    key     = info["key"]
    by_id   = {(n["id"], n["hemisphere"]): n for n in info["neurons"]
               if n["category"] == "Diff"}

    for n in by_id.values():
        n["tract_file"] = None

    for hemi in HEMISPHERES:
        swcs = sorted(glob.glob(f"{TRACT_DIR}/{key}/{hemi}/*.swc"))
        swcs = [s for s in swcs
                if (int(os.path.basename(s)[:-4]), hemi) in by_id]
        if not swcs:
            continue

        coords  = []
        parents = []
        offset  = 0
        for swc in swcs:
            _, nodes = read_swc(swc)
            neuron   = by_id[(int(os.path.basename(swc)[:-4]), hemi)]

            neuron["tract_file"]   = f"Tract_{hemi}"
            neuron["tract_offset"] = offset
            neuron["tract_n"]      = int(len(nodes))

            coords.append(nodes[["x", "y", "z"]].values)
            parents.append(parent_index(nodes))
            offset += len(nodes)

        xyz = symmetrize(np.concatenate(coords))
        with open(f"{OUTPUT_DIR}/lineages/{key}/Tract_{hemi}.bin", "wb") as fh:
            fh.write(xyz.tobytes())
            fh.write(np.concatenate(parents).tobytes())

        info["files"][f"Tract_{hemi}"] = {"path": f"lineages/{key}/Tract_{hemi}.bin",
                                          "nodes": int(offset)}


def update_tracts():
    """Add tracts to the already compiled lineages without rebuilding them."""
    for path in sorted(glob.glob(f"{OUTPUT_DIR}/lineages/*.json")):
        with open(path) as fh:
            info = json.load(fh)

        build_tracts(info)

        with open(path, "w") as fh:
            json.dump(info, fh, separators = (",", ":"))

        n = sum(1 for n in info["neurons"] if n.get("tract_file"))
        print(f"Tracts {info['key']}: {n}")


def update_groups():
    """
    Re-read the SWC metadata and rewrite each lineage's names, acronyms,
    instances, and groups. No geometry is rebuilt.

    """
    for path in sorted(glob.glob(f"{OUTPUT_DIR}/lineages/*.json")):
        with open(path) as fh:
            info = json.load(fh)

        meta = {}
        for cat in CATEGORIES:
            for hemi in HEMISPHERES:
                for swc in glob.glob(f"{SKELETON_DIR}/{cat}_Skeletons/{info['key']}/{hemi}/*.swc"):
                    m = read_meta(swc)
                    meta[(cat, hemi, int(m["id"]))] = m

        missing = 0
        for n in info["neurons"]:
            m = meta.get((n["category"], n["hemisphere"], n["id"]))
            missing += m is None
            n["instance"] = parse_instance(m.get("instance")) if m else None
            # Monikers live in the name, so a moniker edit needs no geometry rebuild
            if m:
                n["acronym"] = clean(m.get("acronym"))
                n["name"]    = m.get("name", m["id"])

        neurons = info.pop("neurons")
        info.update(build_groups(info["name"], neurons))
        info["neurons"] = neurons

        with open(path, "w") as fh:
            json.dump(info, fh, separators = (",", ":"))

        n = sum(len(v) for v in info["instances"].values())
        print(f"Groups {info['key']}: {n} instances" + (f", {missing} neurons without metadata" if missing else ""))


def update_context():
    """Rewrite only the context meshes and their manifest entry."""
    path = f"{OUTPUT_DIR}/manifest.json"
    with open(path) as fh:
        manifest = json.load(fh)

    manifest.pop("cns", None)
    manifest["context"] = build_context_meshes()

    with open(path, "w") as fh:
        json.dump(manifest, fh, indent = 1)


def main():
    if os.path.isdir(OUTPUT_DIR):
        shutil.rmtree(OUTPUT_DIR)
    os.makedirs(OUTPUT_DIR)

    tree    = build_compartments()
    context = build_context_meshes()

    keys = sorted({os.path.basename(p) for cat in CATEGORIES
                   for p in glob.glob(f"{SKELETON_DIR}/{cat}_Skeletons/*")})

    lineages = []
    for key in keys:
        lineages.append(build_lineage(key))
        print(f"Lineage {key}: {lineages[-1]['counts']}")

    lineages.sort(key = lambda l: l["name"].lower())

    manifest = {"space": TARGET_SPACE, "units": "um", "palette": PALETTE,
                "context": context, "compartments": tree, "lineages": lineages}

    with open(f"{OUTPUT_DIR}/manifest.json", "w") as fh:
        json.dump(manifest, fh, indent = 1)


if __name__ == "__main__":
    if "--context-only" in sys.argv:
        update_context()
    elif "--tracts-only" in sys.argv:
        update_tracts()
    elif "--groups-only" in sys.argv:
        update_groups()
    else:
        main()
