# Battery Builder Documentation

## Feature Overview
The Battery Builder (`cell-app/public/battery-builder.html` + [`battery-builder.js`](cell-app/public/battery-builder.js)) allows users to:

- View existing batteries.
- Lookup cell locations.
- Build new packs by selecting available cells, grouping them manually or intelligently, and saving.

Available cells auto-load on page load (tested stage 4, unused).

## Key Features & Buttons

### Cell Selection
- **Auto-Select Best**: Selects top N cells (highest capacity → lowest IR).
- **Auto-Select Worst**: Selects bottom N cells (lowest capacity → highest IR).
- **Intelligent Build**: Filters \"good\" cells (±1.5σ capacity, IR<80mΩ), auto-groups, jumps to review.

### Grouping Modes
- **Manual Drag/Drop**: After selecting exactly N cells, drag from Unassigned to S groups (max P/group).
  - Auto-Arrange: Balances all selected cells intelligently (appears only if Unassigned >0).
  - Proceed to Review: Converts manual groups to review mode with stats.
- **Review Mode**: Shows balanced groups, imbalance %, save-ready.

### Save
- Saves pack with groups/stats if named and complete.

## Intelligent Build vs. Auto-Select Best → Auto-Arrange

**Yes, differences exist. Not always same outcome due to filtering.**

### 1. Cell Selection
| Method                  | Cells Selected                          |
|-------------------------|-----------------------------------------|
| **Auto-Select Best**   | Raw top N (cap↓, IR↑)                  |
| **Intelligent Build**  | Filtered top N good (±1.5σ cap & IR<80)|


**Note:** Standard Deviation (σ): How much capacities vary.

The symbol σ (sigma) is the standard mathematical notation for standard deviation. 

Computes avgCap (mean capacity) and std (σ) from availableCells.
Keeps only cells where |cap - avgCap| <= 1.5 * std AND IR < 80 mΩ.
Ensures similar-capacity cells for series groups → even voltage sag, better balance.

Why 1.5σ? Balances inclusivity (enough cells) with quality (avoids mismatches >~10-15% cap diff). Adjustable in code if needed.

This makes "Intelligent Build" safer than raw top-N selection.

### 2. Grouping
Both use identical `assignCellsIntelligently` (sort cap↓ IR↑, fill least-loaded).

### 3. Outcomes
- **SAME**: No filtering skips.
- **DIFFERENT**: Intelligent skips outliers/high-IR → better/safer packs.

```mermaid
graph TD
    A[availableCells<br/>sorted: cap↓ IR↑] --> B{Auto-Select Best}
    A --> C[Intelligent Build]
    
    B --> D[Select raw top N<br/>→ unassignedCells + manualGroups]
    D --> E{Auto-Arrange?}
    E -->|Yes| F[Pool all selected<br/>sort cap↓ IR↑<br/>assignCellsIntelligently<br/>→ manualGroups]
    E -->|No| G[Manual Drag/Drop]
    F --> H[Proceed to Review<br/>→ packGroups + stats]
    G --> H
    
    C --> I[Filter: ±1.5σ cap & IR<80]
    I --> J{Enough?}
    J -->|No| K[Alert: Abort]
    J -->|Yes| L[Top N good<br/>assignCellsIntelligently<br/>→ packGroups + stats]
    
    H --> M[Save Ready]
    L --> M
    style K fill:#ff9999
```
![Battery Builder Intelligent Build](battery-builder-intelligent-build.png)



**Author**: Anthony Gallon, **Owner/Licensor**: AntzCode Ltd <https://www.antzcode.com>, **Contact**: https://github.com/AntzCode
