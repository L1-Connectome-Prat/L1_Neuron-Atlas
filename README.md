# An Interactive Atlas of Neurons in the Larval Brain

This repository hosts a browser atlas of the first-instar *Drosophila* larval (L1) connectome. It draws the differentiated (Diff) and small undifferentiated (SU) neurons and tracts of [L1_Skeletons](https://github.com/KandimallaPrat/L1_Skeletons), the compartments of [L1_Compartment-Atlas](https://github.com/L1-Connectome-Prat/L1_Compartment-Atlas), the classes and types of [L1_Neuron-Typing](https://github.com/L1-Connectome-Prat/L1_Neuron-Typing), and the compartment connectivity and lineage innervation of [L1_Compartment-Connectivity](https://github.com/L1-Connectome-Prat/L1_Compartment-Connectivity), all in symmetrized space. The data and the definitions behind them are described in those repositories.

The atlas is published at **https://l1-connectome-prat.github.io/L1_Neuron-Atlas/** and runs in any current browser without installation. One address serves all four views: Neuron Explorer, Lineage Explorer, Lineage Innervation, and Compartment Connectivity. The atlas opens on the Neuron Explorer.

## Aim

The typing analysis divides each lineage into classes and types, and its per-lineage figures show those units from fixed orientations. Following one type through a particular compartment, comparing its left and right copies, or following its tract requires the anatomy to be rotated freely and the drawn elements to be chosen. The connectivity figures of the paper are static heatmaps in which a weight is read by eye and a compartment is located from its name alone. The atlas provides the anatomy for every lineage at full resolution, and the Figure 2 and Figure 3 heatmaps with each value and compartment one hover away.

## The Viewer

### Lineage Explorer

**Neurons.** One lineage is shown at a time. The hemisphere control restricts the view to the left side, the right side, or both, and the neuron control selects Diff neurons, SU neurons, or both. The view is rotated by dragging, panned by right-dragging, and zoomed by scrolling.

**Color.** Neurons are colored by lineage, by class, by type, or by instance. Type labels follow `Lineage_Cluster_Acronym`, and the colors follow the palette of the typing figures. An instance is a left-right pair within a type, labelled with its pair letter after the cluster as in L1_Neuron-Typing (`Lineage_ClusterInstance_Acronym`), and each instance takes its own color from the palette. Neurons without a pair keep the type label. When a legend holds more than twelve groups, a filter above it narrows the list, and **All** and **None** act on the groups that match. When both populations are shown, SU types take a pastel version of their color and are drawn with thinner lines. In class mode SU neurons are grey, and in lineage mode the whole lineage is drawn in a single color.

**Legend.** Clicking a name in the legend hides or shows that group, and double-clicking isolates it. Clicking the color bar opens a picker for the color and opacity of that group. A changed color applies to both the full skeletons and the tracts of that group.

**Skeletons.** The line width and neuron opacity sliders apply to every neuron in view. The **Soma** checkbox shows or hides the somas. The **Tract** checkbox replaces each Diff skeleton with its tract, and SU neurons remain as full skeletons.

**Compartments.** The **Brain Mesh** and **Neuropil** checkboxes add the whole CNS and the central-brain neuropil, with a shared Brain opacity slider. The compartment list holds the Level 1 compartments, each expanding to its Level 2 sub-compartments, and the `L` and `R` buttons show a compartment in either hemisphere. Compartments are colored with the atlas palette of the compartment-atlas figure, and a compartment's color square opens the same color and opacity picker as the legend.

### Neuron Explorer

**Search.** A single search box offers suggestions from every level of the typing hierarchy: lineages, classes (`Lineage_Acronym`), types, instances, monikers, and bodyIds. A suggestion lists the neurons of that group, and pressing Enter lists every neuron whose names contain the typed text. The lineage, class, type, instance, and moniker of each row open the corresponding group, so a single instance leads to its type, class, and lineage. The Lineage, Hemisphere, Class, Type, Instance, and Moniker headers each open a menu of the values found in the current search, with their counts, and any combination of values can be kept. SU neurons appear under the class SU. The list is shown twenty neurons at a time.

**Rows.** Each row gives the bodyId, lineage, hemisphere, class, type, instance, and moniker of one neuron, and two thin bars. The upper bar divides the neuron's inputs (PSDs) among the Level 1 compartments and the lower bar its outputs (T-bars), in the atlas palette, with the ipsilateral part of each compartment in full color followed by the contralateral part in a lighter tint. Hovering a segment reports its share of the inputs or outputs. The bars are computed from the Level 1 synapse counts of L1_Neuron-Typing, which hold no SU neurons.

**3D view.** The eye of a row adds the neuron to a 3D view beside the list, drawn over the Brain Mesh with its input and output sites as dots whose size is set by a slider. The sites are the synapse nodes of the skeleton, and their number can differ slightly from the counts behind the bars. Synapse sites are drawn only in this view. The color bar of a neuron in the 3D legend opens the same color and opacity picker as the anatomy legend. The name of a Level 1 compartment in the key adds its left and right sides to the 3D view in their atlas color, and its color square sets their opacity. The bars keep the atlas colors. Dragging the line between the list and the 3D view sets their widths, and a double-click on it restores the default. Closing the list gives the 3D view the full width, and a new search brings the list back. **Clear** at the foot of the panel returns this view to its starting state.

### Compartment Connectivity

The Level 1 and Level 2 connection weights of Figure 2 are drawn in the figure's order and color scale, with the source compartment on the rows and the target on the columns. Level 1 places the SEZ and VNC targets after the central-brain block. Level 2 sets the 80 × 80 brain block and the SEZ–VNC block side by side on shared rows, each with its own color scale. Hovering a square reports its weight and the T-bar and PSD counts behind it. Hovering a compartment name follows its row or column across every block. An anterior view of the central brain and a dorsal view with the SEZ and VNC sit beside the heatmap: a square highlights its source and target compartments, and a name highlights that compartment alone.

### Lineage Innervation

The input (PSD) and output (TBar) fractions of Figure 3 are drawn as the figure's mirrored pair, with the lineages in the figure's row order and the compartments ipsilateral and contralateral to each lineage. Level 1 includes the SEZ and VNC beside the brain, and Level 2 is divided into brain and SEZ-VNC views. Hovering a lineage draws the tracts of its right-hemisphere Diff neurons over an anterior view of the Level 1 compartments, and clicking a lineage keeps it in view.

### Export and Sharing

The anatomy view is exported as a PNG or an SVG. In the SVG the neurons are vector paths grouped by type or class over a raster of the compartments. The address records the state of the atlas, including the open view, the connectivity and innervation levels, and a kept lineage, so a copied link reopens the same view. **Copy link** copies it from the anatomy view. **Clear all** returns every view to its starting state: the search, column filters, and 3D view of the Neuron Explorer, the levels and kept lineage of the heatmaps, and the anatomy view.

## Work in Progress

The Compartment Connectivity and Lineage Innervation views are first versions of those figures in the atlas. The Level 2 innervation views use the color scales of the Figure 3 supplementary panels. The SEZ and VNC colors of the atlas palette are a neutral slate ramp, since the compartment-atlas figure defines none.

## Data Pipeline

The build scripts read the companion repositories through the `PROJECTS_HOME` environment variable and write the files the atlas loads into `docs/data/`. The compiled files are committed, so the atlas can be republished without rerunning any build.

**Lineage Explorer.** `Scripts/build_atlas.py` transforms every skeleton, tract, and compartment from `PK_L1CNS` to `PK_L1CNSsym` and writes them at full resolution. suNB and Dev neurons are left out. The full build runs from the repository root.

```bash
python Scripts/build_atlas.py
```

Two partial builds, also run from the repository root, refresh only the Brain Mesh and Neuropil or only the tracts.

```bash
python Scripts/build_atlas.py --context-only
```

```bash
python Scripts/build_atlas.py --tracts-only
```

A third partial build rereads the skeleton metadata and rewrites the name, acronym, and instance of every neuron and the type, instance, and class labels of every lineage, without rebuilding any geometry. After a moniker is added to `L1_NeuronInformation_PK.csv` and to the neuron's SWC metadata, this build followed by `build_explorer.py` updates the atlas.

```bash
python Scripts/build_atlas.py --groups-only
```

**Connectivity.** `Scripts/build_connectivity.py` reads the Level 1 and Level 2 connectivity tables, the Level 1 and Level 2 lineage innervation tables, their row and column orders, and the atlas colormaps `Compartment_Colors_Atlas_Level1.pkl` and `Compartment_Colors_Atlas_Level2.pkl` from L1_Compartment-Connectivity. It projects the compiled compartment meshes and right-hemisphere tracts into the 2D anterior and dorsal views, and writes `docs/data/connectivity/` and `docs/data/compartment_colors.json`. It reads the output of `build_atlas.py`, so it runs after it, from the repository root.

```bash
python Scripts/build_connectivity.py
```

**Neuron Explorer.** `Scripts/build_explorer.py` reads the neuron metadata written by `build_atlas.py`, the monikers of `L1_NeuronInformation_PK.csv` in L1_Skeletons, the per-neuron Level 1 synapse counts `Synapse-by-Neuron_level1.parquet` of L1_Neuron-Typing, and the Level 1 order and palette used by the heatmaps. It writes the search index with the precomputed bars of every neuron, and the synapse sites of each lineage as node indices into the compiled skeletons, to `docs/data/explorer/`. It runs after `build_atlas.py` and `build_connectivity.py`, from the repository root.

```bash
python Scripts/build_explorer.py
```

A build is previewed by serving `docs/` from the repository root and opening `http://localhost:8000`. After a build is committed and pushed, GitHub Pages republishes the atlas.

```bash
python -m http.server -d docs 8000
```

## Requirements

The anatomy build uses `navis`, the [navis-flybrains fork](https://github.com/KandimallaPrat/navis-flybrains) for the `PK_L1CNS` transforms and templates, `trimesh`, `numpy`, and `pandas`. The connectivity build adds `shapely` for the 2D projections and `matplotlib` and `seaborn` for the figure color scales. The atlas is plain HTML and JavaScript built on Three.js, published with GitHub Pages from the `docs/` folder of the `main` branch.

## Repository Layout

```
.
├── Logo/                        atlas logo source images
├── Scripts/
│   ├── build_atlas.py           compiles skeletons, tracts, and meshes into docs/data/
│   ├── build_connectivity.py    compiles the heatmaps, 2D projections, and atlas palette
│   └── build_explorer.py        compiles the neuron search index, input and output bars, and synapse sites
└── docs/                        the published atlas
    ├── index.html               atlas page and its four views
    ├── js/
    │   ├── app.js               anatomy view
    │   ├── tabs.js              view switching and shared link state
    │   ├── explorer.js          neuron explorer view
    │   └── matrix.js            compartment connectivity and lineage innervation views
    ├── css/style.css            atlas styling
    ├── img/                     logo and browser icons cropped from Logo/L1-Logo.png
    └── data/
        ├── manifest.json        palette, compartment hierarchy, lineage index
        ├── compartment_colors.json  atlas palette for Level 1 and Level 2
        ├── meshes/              compartment, Brain Mesh, and Neuropil meshes
        ├── lineages/            per-lineage neuron metadata, skeletons, and tracts
        ├── connectivity/        heatmap data, color scales, 2D projections, lineage tracts
        └── explorer/            neuron search index with input and output bars, per-lineage synapse sites
```
