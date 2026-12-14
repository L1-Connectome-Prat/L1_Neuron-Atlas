"""
Compile the Neuron Explorer view of the L1 Neuron Atlas.

Reads the neuron metadata already compiled by build_atlas.py, the monikers of
L1_NeuronInformation_PK.csv in L1_Skeletons, and the per-neuron Level 1
synapse counts of L1_Neuron-Typing. Writes one search index with the
precomputed input and output bars of every neuron, plus the synapse sites of
each lineage, under docs/data/explorer/.

Synapse sites are the skeleton nodes labelled 8 (PSDs, inputs) and 7 (T-bars,
outputs). They are stored as node indices into each neuron's skeleton, which
build_atlas.py writes in SWC row order, so no geometry is duplicated.

"""
import os
import glob
import json

import numpy as np
import pandas as pd


#------------------------------------------------------------------------------
PROJECTS_HOME = os.environ["PROJECTS_HOME"]
SKELETON_DIR  = f"{PROJECTS_HOME}/L1_Skeletons/Skeletons"
NEURON_INFO   = f"{PROJECTS_HOME}/L1_Skeletons/Data_Summary/L1_NeuronInformation_PK.csv"
SYNAPSES      = f"{PROJECTS_HOME}/L1_Neuron-Typing/Analysis_Outputs/Synapses/Synapse-by-Neuron_level1.parquet"
LEVEL1_ORDER  = f"{PROJECTS_HOME}/L1_Compartment-Connectivity/Data_Helpers/Compartment_Order_Level1.npy"
ATLAS_DATA    = f"{PROJECTS_HOME}/L1_Neuron-Atlas/docs/data"
OUTPUT_DIR    = f"{ATLAS_DATA}/explorer"

INPUT_LABEL   = 8
OUTPUT_LABEL  = 7
CONNECTORS    = {"PSDs": "in", "TBars": "out"}


#------------------------------------------------------------------------------
def write_json(path, obj):
    """Write compact JSON under docs/data/explorer/."""
    path = f"{OUTPUT_DIR}/{path}"
    os.makedirs(os.path.dirname(path), exist_ok = True)
    with open(path, "w") as fh:
        json.dump(obj, fh, separators = (",", ":"))


def level1_compartments():
    """Level 1 compartment names in the order of the connectivity figures."""
    order = [str(n).rsplit("_", 1)[0] for n in np.load(LEVEL1_ORDER, allow_pickle = True)]

    return list(dict.fromkeys(order))


#------------------------------------------------------------------------------
def build_bars(compartments):
    """
    Input and output bars of every neuron, as flat [segment, count, ...] lists.

    A segment is 2 * compartment index, plus 1 when the compartment lies in
    the hemisphere opposite the soma. Segments follow the Level 1 order with
    the same side before the opposite side. Compartments without synapses
    are left out.

    """
    syn   = pd.read_parquet(SYNAPSES)
    index = {c: i for i, c in enumerate(compartments)}

    syn["base"]     = syn.Compartment.str.rsplit("_", n = 1).str[0]
    syn["opposite"] = syn.Compartment.str.rsplit("_", n = 1).str[1] != syn.Hemisphere
    syn["segment"]  = syn.base.map(index) * 2 + syn.opposite.astype(int)

    missing = sorted(set(syn.base) - set(index))
    if missing:
        raise ValueError(f"Compartments outside the Level 1 order: {missing}")

    bars = {}
    for (body, connector), df in syn.groupby(["bodyId", "Connector"]):
        df = df.groupby("segment").Count.sum().sort_index()
        df = df[df > 0]
        bars.setdefault(int(body), {})[CONNECTORS[connector]] = \
            [int(v) for pair in zip(df.index, df.values) for v in pair]

    return bars


def build_synapses(info):
    """
    Synapse node indices of every neuron of one lineage, read from the SWCs.

    The node count of each SWC is checked against the compiled skeleton, so
    an index always points at the same node in the atlas geometry.

    """
    by_id = {(n["category"], n["hemisphere"], n["id"]): n for n in info["neurons"]}
    sites = {}

    for (cat, hemi, body), n in by_id.items():
        swc   = f"{SKELETON_DIR}/{cat}_Skeletons/{info['key']}/{hemi}/{body}.swc"
        label = pd.read_csv(swc, sep = r"\s+", comment = "#", header = None, usecols = [1])[1].values
        if len(label) != n["n"]:
            raise ValueError(f"{swc}: {len(label)} nodes, the atlas has {n['n']}")

        inputs  = np.flatnonzero(label == INPUT_LABEL).tolist()
        outputs = np.flatnonzero(label == OUTPUT_LABEL).tolist()
        if inputs or outputs:
            sites[str(body)] = {"i": inputs, "o": outputs}

    return sites


#------------------------------------------------------------------------------
def main():
    compartments = level1_compartments()
    with open(f"{ATLAS_DATA}/compartment_colors.json") as fh:
        colors = json.load(fh)["level1"]

    monikers = pd.read_csv(NEURON_INFO).set_index("bodyId").Moniker
    monikers = monikers[monikers.notna() & (monikers != "NA")].to_dict()
    bars     = build_bars(compartments)

    lineages = []
    rows     = []
    for path in sorted(glob.glob(f"{ATLAS_DATA}/lineages/*.json"), key = lambda p: os.path.basename(p).lower()):
        with open(path) as fh:
            info = json.load(fh)

        li = len(lineages)
        lineages.append({"key": info["key"], "name": info["name"]})

        type_label = {(cat, t["cluster"]): t["label"] for cat in info["types"] for t in info["types"][cat]}
        inst_label = {(cat, t["cluster"], t["instance"]): t["label"]
                      for cat in info["instances"] for t in info["instances"][cat]}

        # Lineage order, Diff before SU, then type, instance, and hemisphere
        neurons = sorted(info["neurons"], key = lambda n: (n["category"] != "Diff",
                                                           n["cluster"] is None, n["cluster"] or 0,
                                                           n["instance"] is None, n["instance"] or "",
                                                           n["hemisphere"], n["id"]))
        for n in neurons:
            cat  = n["category"]
            bar  = bars.get(n["id"], {})
            inst = n["instance"]
            rows.append([n["id"], li, cat[0], n["hemisphere"][0],
                         n["acronym"] if cat == "Diff" else "",
                         n["cluster_raw"],
                         inst or "",
                         monikers.get(n["id"], ""),
                         type_label[(cat, n["cluster"])],
                         inst_label[(cat, n["cluster"], inst)] if inst else "",
                         bar.get("in", []), bar.get("out", [])])

        write_json(f"synapses/{info['key']}.json", build_synapses(info))
        print(f"Explorer {info['key']}: {len(neurons)} neurons")

    write_json("neurons.json", {
        "compartments": compartments,
        "colors":       [colors[c] for c in compartments],
        "lineages":     lineages,
        "fields":       ["id", "lineage", "category", "hemisphere", "class", "type", "instance",
                         "moniker", "type_label", "instance_label", "inputs", "outputs"],
        "neurons":      rows,
    })

    n_bars = sum(1 for r in rows if r[10] or r[11])
    print(f"{len(rows)} neurons, {n_bars} with Level 1 synapse bars, {len(monikers)} monikers")


if __name__ == "__main__":
    main()
