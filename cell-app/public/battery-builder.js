let cells = [];
let batteries = [];
let banks = [];
let availableCells = [];
let selectedCells = [];
let packGroups = [];
let unassignedCells = [];
let manualGroups = [];
let locatedCells = new Set();

$(document).ready(function() {
    loadData();
    $('#back-home').click(function() {
        window.location.href = 'index.html';
    });
    $('#logout').click(function() {
        window.location.href = '/logout';
    });
    $('#series, #parallel').on('input', updateRequiredCount);
    $('#intelligent-build').click(intelligentBuild);
    $('#auto-select').click(autoSelectCells);
    $('#auto-select-worst').click(autoSelectWorstCells);
    $('#clear-selection').click(clearSelection);
    $('#save-battery').click(saveBattery);
    $('#lookup-cell').click(function() {
        $('#lookup-modal').show();
        $('#cell-number-input').focus();
    });
    $('#close-lookup').click(function() {
        $('#lookup-modal').hide();
        $('#cell-number-input').val('');
        $('#lookup-result').empty();
        locatedCells.clear();
        displayBatteries();
    });
    $('#lookup-form').submit(lookupCell);
    $(document).on('click', '.delete-battery', function() {
        const id = $(this).data('id');
        if (confirm(`Delete battery ${id} and free its cells?`)) {
            $.ajax({
                url: `/api/batteries/${id}`,
                type: 'DELETE',
                success: function() {
                    loadData();
                },
                error: function() {
                    alert('Error deleting battery');
                }
            });
        }
    });

    // Drag and drop handlers for manual grouping
    $(document).on('dragstart', '.draggable-cell', function(e) {
        const $cell = $(this);
        const bank = $cell.data('bank');
        const cellNumber = $cell.data('cell');
        const cap = parseFloat($cell.data('cap') || 0);
        const ir = parseFloat($cell.data('ir') || 999);
        const cellData = {bank, cellNumber, capacityMwh: cap, ir};
        e.originalEvent.dataTransfer.setData('text/plain', JSON.stringify(cellData));
        $cell.addClass('dragging');
    });

    $(document).on('dragend', '.draggable-cell', function() {
        $(this).removeClass('dragging');
    });

    $(document).on('dragenter', '.drop-zone', function(e) {
        e.preventDefault();
        e.originalEvent.dataTransfer.dropEffect = 'move';
        $(this).addClass('drag-over');
    });

    $(document).on('dragleave', '.drop-zone', function(e) {
        if (!$(e.relatedTarget).closest('.drop-zone').length) {
            $(this).removeClass('drag-over');
        }
    });

    $(document).on('dragover', '.drop-zone', function(e) {
        e.preventDefault();
        e.originalEvent.dataTransfer.dropEffect = 'move';
    });

    $(document).on('drop', '.drop-zone', function(e) {
        e.preventDefault();
        const cellStr = e.originalEvent.dataTransfer.getData('text/plain');
        const cell = JSON.parse(cellStr);
        const targetGroupIdx = parseInt($(this).data('group'));
        handleDrop(cell, targetGroupIdx);
        displaySelectedPreview();
    });

    $(document).on('click', '#auto-arrange-btn', autoArrangeGroups);
});

function loadData() {
    $.when(
        $.get('/api/cells'),
        $.get('/api/batteries'),
        $.get('/api/banks')
    ).done(function(cellsData, batteriesData, banksData) {
        cells = cellsData[0];
        batteries = batteriesData[0];
        banks = banksData[0] || [];
        displayBatteries();
        let options = '<option value="all">All Banks</option>';
        banks.forEach(bank => {
            options += `<option value="${bank}">${bank}</option>`;
        });
        options += '<option value="legacy">Legacy</option>';
        $('#bank-select').html(options);

        let lookupOptions = '';
        banks.forEach(bank => {
            lookupOptions += `<option value="${bank}">${bank}</option>`;
        });
        lookupOptions += '<option value="legacy">Legacy</option>';
        $('#lookup-bank-select').html(`<option value="">Select Bank</option>` + lookupOptions);

        updateRequiredCount(); // Initial
        findAvailableCells();
    });
}

function displayBatteries() {
    $('#batteries-list').empty();
    batteries.forEach(bat => {
        const s = bat.series || 1;
        const p = bat.parallel || 1;
        const cellCount = bat.cells.length;
        let totalWh = 'N/A';
        let nominalV = (3.7 * s).toFixed(1);
        let maxV = (4.2 * s).toFixed(1);
        let weakestWh = 'N/A';
        let summaryExtra = '';
        if (bat.groups && bat.groups.length === s) {
            const groupTotalsWh = bat.groups.map(g => g.totalMwh / 1000);
            totalWh = groupTotalsWh.reduce((sum, wh) => sum + wh, 0).toFixed(1);
            weakestWh = Math.min(...groupTotalsWh).toFixed(1);
            summaryExtra = ` | Limited: ${weakestWh * s} Wh | Nom: ${nominalV}V | Max: ${maxV}V`;
        } else {
            const totalMwh = bat.cells.reduce((sum, c) => sum + (parseFloat(c.capacityMwh) || 0), 0);
            totalWh = (totalMwh / 1000).toFixed(1);
            summaryExtra = ` | Nom: ${nominalV}V | Max: ${maxV}V`;
        }
        let detailsHtml = '';
        if (bat.groups && bat.groups.length === s) {
            bat.groups.forEach((group, idx) => {
                const groupWh = (group.totalMwh / 1000).toFixed(1);
                detailsHtml += `
                    <div class="battery-group">
                        <div class="group-stat">Group ${idx+1}: ${groupWh} Wh (Eff IR: ${group.effIr} mΩ)</div>
                        <div class="group-grid">
                            ${group.cells.map(c => {
                                const key = `${c.bank}-${c.cellNumber}`;
                                const locatedClass = locatedCells.has(key) ? ' located' : '';
                                return `<div class="saved-cell${locatedClass}" data-bank="${c.bank}" data-cell="${c.cellNumber}">${c.bank}-${c.cellNumber}</div>`;
                            }).join('')}
                        </div>
                    </div>
                `;
            });
        } else {
            detailsHtml = `
                <div class="battery-group">
                    <div class="group-stat">Legacy pack</div>
                    <div class="group-grid">
                        ${bat.cells.map(c => {
                            const key = `${c.bank}-${c.cellNumber}`;
                            const locatedClass = locatedCells.has(key) ? ' located' : '';
                            return `<div class="saved-cell${locatedClass}" data-bank="${c.bank}" data-cell="${c.cellNumber}">${c.bank}-${c.cellNumber}</div>`;
                        }).join('')}
                    </div>
                </div>
            `;
        }
        $('#batteries-list').append(`
            <li data-id="${bat.id}">
                <div class="battery-header">
                    <strong>${bat.name}</strong> (${s}S${p}P, ${cellCount} cells, ${totalWh} Wh${summaryExtra})
                    <button class="delete-battery" data-id="${bat.id}" title="Delete battery and free cells">🗑️ Delete</button>
                </div>
                <details>
                    <summary>Details</summary>
                    ${detailsHtml}
                </details>
            </li>
        `);
    });
}

function findAvailableCells() {
    const bankFilter = $('#bank-select').val();
    let testedCells = cells.filter(c => parseInt(c.stage || 0) === 4 && !c.usedInBattery);
    if (bankFilter !== 'all') {
        testedCells = testedCells.filter(c => c.bank === bankFilter);
    }
    availableCells = testedCells.sort((a, b) => {
        const capA = parseFloat(a.capacityMwh || 0);
        const capB = parseFloat(b.capacityMwh || 0);
        if (capA !== capB) return capB - capA; // Highest capacity first
        const irA = parseFloat(a.internalResistance || 999);
        const irB = parseFloat(b.internalResistance || 999);
        return irA - irB; // Lower IR second
    });
    displayAvailableCells();
    updateSaveButton();
}

function displayAvailableCells() {
    $('#available-list').empty();
    availableCells.forEach(cell => {
        const cap = parseFloat(cell.capacityMwh || 0);
        const irNum = parseFloat(cell.internalResistance || 999);
        const ir = cell.internalResistance || 'N/A';
        $('#available-list').append(`
            <div class="cell-item">
                <label>
                    <input type="checkbox" data-bank="${cell.bank}" data-cell="${cell.cellNumber}" data-cap="${cap}" data-ir="${irNum}">
                    ${cell.bank}-${cell.cellNumber} | ${cap.toFixed(2)} mWh | IR: ${ir}
                </label>
            </div>
        `);
    });
    $('.cell-item input').change(updateSelection);
}

function updateRequiredCount() {
    const s = parseInt($('#series').val()) || 1;
    const p = parseInt($('#parallel').val()) || 1;
    const required = s * p;
    $('#pack-stats').html(`Required cells: ${required}`);
    if (selectedCells.length !== required) {
        $('#save-battery').hide();
    }
}

function updateSelection() {
    packGroups = [];
    selectedCells = [];
    $('.cell-item input:checked').each(function() {
        const bank = $(this).data('bank');
        const cellNumber = $(this).data('cell');
        const cap = parseFloat($(this).data('cap'));
        const ir = parseFloat($(this).data('ir') || 999);
        selectedCells.push({bank, cellNumber, capacityMwh: cap, ir});
    });
    selectedCells.sort((a, b) => b.capacityMwh - a.capacityMwh);
    const s = parseInt($('#series').val()) || 1;
    const p = parseInt($('#parallel').val()) || 1;
    const required = s * p;
    if (selectedCells.length === required) {
        unassignedCells = [...selectedCells];
        manualGroups = Array.from({length: s}, () => ({cells: []}));
    } else {
        unassignedCells = [];
        manualGroups = [];
    }
    displaySelectedPreview();
    updateSaveButton();
}

function displaySelectedPreview() {
    const s = parseInt($('#series').val()) || 1;
    const p = parseInt($('#parallel').val()) || 1;
    let totalMwh = 0;
    let groupStatsHtml = '';
    let gridHtml = [];
    let imbalanceHtml = '';
    if (packGroups.length > 0 && packGroups.length === s) {
        const totals = packGroups.map(g => g.totalMwh);
        const weakestGroupMwh = Math.min(...totals);
        const packEnergyWh = ((weakestGroupMwh * s) / 1000).toFixed(3);
        const weakestWh = (weakestGroupMwh / 1000).toFixed(3);
        const totalMwh = packGroups.reduce((sum, g) => sum + g.totalMwh, 0);
        const totalWh = (totalMwh / 1000).toFixed(1);
        const nominalV = (3.7 * s).toFixed(1);
        const maxV = (4.2 * s).toFixed(1);
        const avgMwh = (totalMwh / (s * p)).toFixed(2);
        const imbalance = packGroups.imbalancePct || 0;
        const warningClass = packGroups.warning ? 'warning' : '';
        imbalanceHtml = `<span class="imbalance ${warningClass}">Imbalance: ${imbalance}% ${packGroups.warning ? '⚠️' : '✅'}</span>`;
        $('#pack-stats').html(`
            Intelligent: ${s*p}/${s*p} cells | Pack Energy (limited by weakest group): ${packEnergyWh} Wh | Weakest group: ${weakestWh} Wh | Total: ${totalWh} Wh | Nominal: ${nominalV}V | Max: ${maxV}V | ${imbalanceHtml}
        `);
        packGroups.forEach((group, idx) => {
            groupStatsHtml += `<div class="group-stat">Group ${idx+1}: ${group.totalMwh.toFixed(1)} mWh, Eff IR: ${group.effIr} mΩ</div>`;
        });
        packGroups.forEach((group, row) => {
            let rowHtml = `<div class="series-row"><div class="group-label">${row+1}: ${group.totalMwh.toFixed(1)}mWh / ${group.effIr}mΩ</div>`;
            group.cells.forEach(cell => {
                rowHtml += `<div class="parallel-cell">${cell.bank}-${cell.cellNumber} (${cell.capacityMwh.toFixed(2)})</div>`;
            });
            rowHtml += '</div>';
            gridHtml.push(rowHtml);
        });
    } else if (manualGroups.length > 0) {
           let manualHtml = '<div class="manual-section">';
           const unassignedTotalMwh = unassignedCells.reduce((sum, cell) => sum + cell.capacityMwh, 0);
           const unassignedWh = (unassignedTotalMwh / 1000).toFixed(1);
           manualHtml += '<div class="drop-zone unassigned-section" data-group="-1"><h4>Unassigned: ' + unassignedWh + ' Wh (' + unassignedCells.length + ' cells)</h4><div class="cells-container">';
           unassignedCells.forEach(function(cell) {
               manualHtml += '<div class="draggable-cell" data-bank="' + cell.bank + '" data-cell="' + cell.cellNumber + '" data-cap="' + cell.capacityMwh + '" data-ir="' + cell.ir + '" draggable="true">' + cell.bank + '-' + cell.cellNumber + ' (' + cell.capacityMwh.toFixed(2) + 'mWh)</div>';
           });
           manualHtml += '</div></div>';
           if (unassignedCells.length > 0) {
               manualHtml += '<div style="text-align: center; margin: 20px 0; padding: 10px; border: 1px solid #ddd; border-radius: 6px; background: #f8f9fa;"><button id="auto-arrange-btn" type="button" style="padding: 12px 24px; background: #007bff; color: white; border: none; border-radius: 6px; font-size: 16px; cursor: pointer; box-shadow: 0 4px 8px rgba(0,123,255,0.3);">🔄 Auto-Arrange</button></div>';
           }
           manualGroups.forEach(function(group, idx) {
               const groupTotalMwh = group.cells.reduce((sum, cell) => sum + cell.capacityMwh, 0);
               const groupWh = (groupTotalMwh / 1000).toFixed(1);
               const groupEffIr = parallelIR(group.cells).toFixed(1);
               manualHtml += '<div class="drop-zone group-section" data-group="' + idx + '"><h4>Group ' + (idx+1) + ': ' + groupWh + ' Wh, Eff IR ' + groupEffIr + ' mΩ (' + group.cells.length + '/' + p + ')</h4><div class="cells-container">';
               group.cells.forEach(function(cell) {
                   manualHtml += '<div class="draggable-cell" data-bank="' + cell.bank + '" data-cell="' + cell.cellNumber + '" data-cap="' + cell.capacityMwh + '" data-ir="' + cell.ir + '" draggable="true">' + cell.bank + '-' + cell.cellNumber + ' (' + cell.capacityMwh.toFixed(2) + 'mWh)</div>';
               });
               manualHtml += '</div></div>';
           });
           manualHtml += '</div>';
           $('#selected-grid').html(manualHtml);
           const assignedCount = manualGroups.reduce((sum, g) => sum + g.cells.length, 0);
           const isManualComplete = unassignedCells.length === 0 && assignedCount === s * p;
           let packStatsHtml;
           if (isManualComplete) {
               let manualTotals = manualGroups.map(g => g.cells.reduce((sum, cell) => sum + cell.capacityMwh, 0));
               const weakestMwh = Math.min(...manualTotals);
               const packEnergyWh = ((weakestMwh * s) / 1000).toFixed(3);
               const weakestWh = (weakestMwh / 1000).toFixed(3);
               const totalMwh = manualTotals.reduce((sum, t) => sum + t, 0);
               const totalWh = (totalMwh / 1000).toFixed(1);
               const nominalV = (3.7 * s).toFixed(1);
               const maxV = (4.2 * s).toFixed(1);
               const spread = Math.max(...manualTotals) - weakestMwh;
               const imbalancePct = (spread / weakestMwh * 100).toFixed(1);
               const warningClass = parseFloat(imbalancePct) > 3 ? 'warning' : '';
               const imbalanceHtml = `<span class="imbalance ${warningClass}">Imbalance: ${imbalancePct}% ${warningClass ? '⚠️' : '✅'}</span>`;
               packStatsHtml = `Manual: ${s*p}/${s*p} cells | Pack Energy (limited by weakest group): ${packEnergyWh} Wh | Weakest group: ${weakestWh} Wh | Total: ${totalWh} Wh | Nominal: ${nominalV}V | Max: ${maxV}V | ${imbalanceHtml}`;
           } else {
               packStatsHtml = `Manual grouping: ${assignedCount}/${s*p} assigned | ${unassignedCells.length} unassigned | Drag cells to groups (max ${p}/group)`;
           }
           $('#pack-stats').html(packStatsHtml);

           if (isManualComplete) {
               let $reviewBtn = $('#proceed-review-btn');
               if ($reviewBtn.length === 0) {
                   $reviewBtn = $('<button id="proceed-review-btn" type="button" style="padding: 12px 24px; background: #28a745; color: white; border: none; border-radius: 6px; font-size: 16px; cursor: pointer; box-shadow: 0 4px 8px rgba(40,167,69,0.3);">✅ Proceed to Review</button>');
                   $reviewBtn.on('click', proceedToReview);
                   $('#action-buttons').append($reviewBtn);
               }
               $reviewBtn.show();
           } else {
               $('#proceed-review-btn').hide();
           }
           return;
       } else {
           totalMwh = selectedCells.reduce((sum, c) => sum + c.capacityMwh, 0);
           const totalWh = totalMwh * 1000;
           const nominalV = 3.7 * s;
           const maxV = 4.2 * s;
           const avgMwh = selectedCells.length > 0 ? totalMwh / selectedCells.length : 0;
           $('#pack-stats').html(`
               Selected: ${selectedCells.length}/${s*p} cells | Total: ${totalWh.toFixed(0)} Wh | Avg: ${avgMwh.toFixed(2)} mWh/cell | Nominal: ${nominalV}V | Max: ${maxV}V
           `);
           for (let row = 0; row < s; row++) {
               let rowHtml = '<div class="series-row">';
               for (let col = 0; col < p; col++) {
                   const idx = row * p + col;
                   if (idx < selectedCells.length) {
                       const cell = selectedCells[idx];
                       rowHtml += `<div class="parallel-cell">${cell.bank}-${cell.cellNumber} (${cell.capacityMwh.toFixed(2)} mWh)</div>`;
                   } else {
                       rowHtml += '<div class="parallel-cell empty">Empty</div>';
                   }
               }
               rowHtml += '</div>';
               gridHtml.push(rowHtml);
           }
       }
    $('#pack-stats').append(groupStatsHtml);
    $('#selected-grid').html(gridHtml.join(''));
}

function updateSaveButton() {
    const s = parseInt($('#series').val()) || 1;
    const p = parseInt($('#parallel').val()) || 1;
    if (selectedCells.length === s * p && $('#battery-name').val().trim() &&
        (packGroups.length === s ||
         (manualGroups.length === s && unassignedCells.length === 0 &&
          manualGroups.every(g => g.cells.length === p)))) {
        $('#save-battery').show();
    } else {
        $('#save-battery').hide();
    }
}

function autoSelectCells() {
    const s = parseInt($('#series').val()) || 1;
    const p = parseInt($('#parallel').val()) || 1;
    const required = s * p;
    if (availableCells.length >= required) {
        const topCells = availableCells.slice(0, required);
        $('.cell-item input').prop('checked', false);
        topCells.forEach(cell => {
            $(`.cell-item input[data-bank="${cell.bank}"][data-cell="${cell.cellNumber}"]`).prop('checked', true);
        });
        updateSelection();
    } else {
        alert(`Not enough available cells. Need ${required}, have ${availableCells.length}`);
    }
}

function autoSelectWorstCells() {
    const s = parseInt($('#series').val()) || 1;
    const p = parseInt($('#parallel').val()) || 1;
    const required = s * p;
    if (availableCells.length >= required) {
        const worstCells = availableCells.slice().sort((a, b) => {
            const capA = parseFloat(a.capacityMwh || 0);
            const capB = parseFloat(b.capacityMwh || 0);
            if (capA !== capB) return capA - capB; // lowest capacity first
            const irA = parseFloat(a.internalResistance || 999);
            const irB = parseFloat(b.internalResistance || 999);
            return irB - irA; // highest IR first
        }).slice(0, required);
        $('.cell-item input').prop('checked', false);
        worstCells.forEach(cell => {
            $(`.cell-item input[data-bank="${cell.bank}"][data-cell="${cell.cellNumber}"]`).prop('checked', true);
        });
        updateSelection();
    } else {
        alert(`Not enough available cells. Need ${required}, have ${availableCells.length}`);
    }
}

function autoArrangeGroups() {
    const allCells = [...unassignedCells];
    manualGroups.forEach(g => allCells.push(...g.cells));
    const s = parseInt($('#series').val()) || 1;
    const p = parseInt($('#parallel').val()) || 1;
    const groups = assignCellsIntelligently(allCells, s, p);
    manualGroups = groups.map(g => ({cells: g.cells}));
    unassignedCells = [];
    displaySelectedPreview();
}

function clearSelection() {
    $('.cell-item input').prop('checked', false);
    selectedCells = [];
    packGroups = [];
    unassignedCells = [];
    manualGroups = [];
    $('#proceed-review-btn').remove();
    $('#auto-arrange-btn').remove();
    $('#selected-grid').empty();
    $('#pack-stats').html('');
    $('#save-battery').hide();
}

function handleDrop(cell, targetGroupIdx) {
    const p = parseInt($('#parallel').val()) || 1;
    const s = parseInt($('#series').val()) || 1;

    // Remove from source
    const unassignedIdx = unassignedCells.findIndex(c => c.bank === cell.bank && c.cellNumber === cell.cellNumber);
    if (unassignedIdx !== -1) {
        unassignedCells.splice(unassignedIdx, 1);
    } else {
        for (let i = 0; i < s; i++) {
            const gIdx = manualGroups[i].cells.findIndex(c => c.bank === cell.bank && c.cellNumber === cell.cellNumber);
            if (gIdx !== -1) {
                manualGroups[i].cells.splice(gIdx, 1);
                break;
            }
        }
    }

    // Add to target
    let success = false;
    if (targetGroupIdx === -1) {
        unassignedCells.push(cell);
        success = true;
    } else if (targetGroupIdx >= 0 && targetGroupIdx < s) {
        if (manualGroups[targetGroupIdx].cells.length < p) {
            manualGroups[targetGroupIdx].cells.push(cell);
            success = true;
        }
    }

    if (!success) {
        // Revert
        if (unassignedIdx !== -1) {
            unassignedCells.push(cell);
        } else {
            unassignedCells.push(cell); // fallback
        }
        alert('Group full!');
        return;
    }
}

function proceedToReview() {
    const s = parseInt($('#series').val()) || 1;
    packGroups = manualGroups.map(group => {
        const cellsCopy = [...group.cells];
        const totalMwh = cellsCopy.reduce((sum, cell) => sum + cell.capacityMwh, 0);
        const effIr = parallelIR(cellsCopy);
        return {
            cells: cellsCopy,
            totalMwh,
            effIr
        };
    });
    packGroups.sort((a, b) => b.totalMwh - a.totalMwh);
    const totals = packGroups.map(g => g.totalMwh);
    const weakest = Math.min(...totals);
    const spread = Math.max(...totals) - weakest;
    const imbalancePct = (spread / weakest * 100).toFixed(1);
    packGroups.imbalancePct = imbalancePct;
    packGroups.warning = parseFloat(imbalancePct) > 3;
    manualGroups = [];
    unassignedCells = [];
    $('#proceed-review-btn').remove();
    $('#auto-arrange-btn').remove();
    displaySelectedPreview();
    updateSaveButton();
}

function parallelIR(cells) {
    const irs = cells.map(c => c.ir).filter(ir => ir > 0);
    if (irs.length === 0) return 999;
    const invSum = irs.reduce((sum, ir) => sum + (1 / ir), 0);
    return Math.round((1 / invSum) * 100) / 100;
}

function assignCellsIntelligently(cells, s, p) {
    const sorted = [...cells].sort((a, b) => {
        if (b.capacityMwh !== a.capacityMwh)
            return b.capacityMwh - a.capacityMwh;
        return (a.ir ?? 999) - (b.ir ?? 999);
    });

    const groups = Array.from({ length: s }, () => ({
        cells: [],
        totalMwh: 0
    }));

    for (const cell of sorted) {
        const target = groups
            .filter(g => g.cells.length < p)
            .sort((a, b) => a.totalMwh - b.totalMwh)[0];

        target.cells.push(cell);
        target.totalMwh += cell.capacityMwh;
    }

    return groups;
}

function intelligentBuild() {
    const s = parseInt($('#series').val()) || 1;
    const p = parseInt($('#parallel').val()) || 1;
    const required = s * p;
    if (availableCells.length < required) {
        alert(`Not enough cells. Need ${required}, have ${availableCells.length}`);
        return;
    }
    // Adaptive capacity filter
    const avgCap = availableCells.reduce((sum, c) => sum + parseFloat(c.capacityMwh || 0), 0) / availableCells.length;
    const variance = availableCells.reduce((sum, c) => sum + Math.pow(parseFloat(c.capacityMwh || 0) - avgCap, 2), 0) / availableCells.length;
    const std = Math.sqrt(variance);
    let goodCells = availableCells.filter(c => {
        const cap = parseFloat(c.capacityMwh || 0);
        const ir = parseFloat(c.internalResistance || 999);
        return Math.abs(cap - avgCap) <= 1.5 * std && ir < 80;
    });
    if (goodCells.length < required) {
        alert(`Not enough good cells (±1.5σ cap, IR<80mΩ). Need ${required}, have ${goodCells.length}`);
        return;
    }
    // Prepare cell objects with ir
    goodCells = goodCells.map(cell => ({
        bank: cell.bank,
        cellNumber: cell.cellNumber,
        capacityMwh: parseFloat(cell.capacityMwh || 0),
        ir: parseFloat(cell.internalResistance || 999)
    })).sort((a, b) => {
        if (b.capacityMwh !== a.capacityMwh) return b.capacityMwh - a.capacityMwh;
        return a.ir - b.ir;
    }).slice(0, required);
    // Least-loaded assignment
    const groups = assignCellsIntelligently(goodCells, s, p);
    // Compute stats and imbalance
    packGroups = groups.map(group => {
        const totalMwh = group.totalMwh;
        const effIr = parallelIR(group.cells);
        return { cells: group.cells, totalMwh, effIr };
    });
    const totals = packGroups.map(g => g.totalMwh);
    const weakest = Math.min(...totals);
    const spread = Math.max(...totals) - weakest;
    const imbalancePct = (spread / weakest * 100).toFixed(1);
    packGroups.imbalancePct = imbalancePct;
    packGroups.warning = parseFloat(imbalancePct) > 3;
    packGroups.sort((a, b) => b.totalMwh - a.totalMwh);
    selectedCells = packGroups.flatMap(g => g.cells);
    // Select checkboxes
    $('.cell-item input').prop('checked', false);
    selectedCells.forEach(cell => {
        $(`.cell-item input[data-bank="${cell.bank}"][data-cell="${cell.cellNumber}"]`).prop('checked', true);
    });
    displaySelectedPreview();
    updateSaveButton();
}

function saveBattery(e) {
    e.preventDefault();
    const name = $('#battery-name').val().trim();
    const s = parseInt($('#series').val());
    const p = parseInt($('#parallel').val());
    const battery = {
        name,
        series: s,
        parallel: p,
        cells: selectedCells.map(c => ({bank: c.bank, cellNumber: c.cellNumber, capacityMwh: c.capacityMwh})),
        createdDate: new Date().toISOString()
    };
    if (packGroups.length === s) {
        battery.groups = packGroups.map(g => ({
            totalMwh: g.totalMwh,
            effIr: g.effIr,
            cells: g.cells.map(c => ({bank: c.bank, cellNumber: c.cellNumber}))
        }));
    } else if (manualGroups.length === s && unassignedCells.length === 0 && manualGroups.every(g => g.cells.length === p)) {
        const computedGroups = manualGroups.map(group => {
            const totalMwh = group.cells.reduce((sum, cell) => sum + cell.capacityMwh, 0);
            const effIr = parallelIR(group.cells);
            return {
                totalMwh,
                effIr,
                cells: group.cells.map(c => ({
                    bank: c.bank,
                    cellNumber: c.cellNumber
                }))
            };
        });
        battery.groups = computedGroups;
    }
    $.ajax({
        url: '/api/batteries',
        type: 'POST',
        contentType: 'application/json',
        data: JSON.stringify(battery),
        success: function() {
            alert('Battery saved successfully!');
            const savedBanksCells = selectedCells.map(c => ({bank: c.bank, cellNumber: c.cellNumber}));
            $('#battery-form')[0].reset();
            clearSelection();
            // Optimistically remove saved cells from available list
            availableCells = availableCells.filter(cell =>
                !savedBanksCells.some(saved => saved.bank === cell.bank && saved.cellNumber === parseInt(cell.cellNumber))
            );
            displayAvailableCells();
            // Sync with server
            loadData();
        },
        error: function() {
            alert('Error saving battery');
        }
    });
}

function lookupCell(e) {
    e.preventDefault();
    const bank = $('#lookup-bank-select').val();
    if (!bank || bank === '') {
        $('#lookup-result').html('<p style="color: red;">Select a bank</p>');
        $('#cell-number-input').focus();
        return;
    }
    const cellStr = $('#cell-number-input').val().trim();
    const cellNumber = parseInt(cellStr);
    if (isNaN(cellNumber) || cellNumber < 1) {
        $('#lookup-result').html('<p style="color: red;">Enter valid cell number</p>');
        $('#cell-number-input').focus().select();
        return;
    }
    const cell = cells.find(c => c.bank === bank && parseInt(c.cellNumber) === cellNumber);
    if (!cell) {
        $('#lookup-result').html(`<p style="color: red;">Cell ${bank}-${cellNumber} not found</p>`);
        $('#cell-number-input').focus().select();
        return;
    }
    const cellKey = `${bank}-${cellNumber}`;
    if (!cell.usedInBattery) {
        $('#lookup-result').html(`<p>✅ Cell <strong>${cellKey}</strong> belongs to bank <strong>${bank}</strong></p>`);
    } else {
        const batId = cell.usedInBattery;
        const bat = batteries.find(b => b.id === batId);
        let resultHtml = `✅ Cell <strong>${cellKey}</strong> belongs to battery <strong>${cell.batteryName || batId}</strong>`;
        if (bat && bat.groups && bat.groups.length > 0) {
            let groupNum = -1;
            for (let i = 0; i < bat.groups.length; i++) {
                const groupCells = bat.groups[i].cells;
                if (groupCells.some(gc => gc.bank === bank && parseInt(gc.cellNumber) === cellNumber)) {
                    groupNum = i + 1;
                    break;
                }
            }
            if (groupNum !== -1) {
                resultHtml += `, <strong>Group ${groupNum}</strong>`;
            }
        }
        $('#lookup-result').html(`<p>${resultHtml}</p>`);
    }
    locatedCells.add(cellKey);
    displayBatteries();
    $('#cell-number-input').val('').focus().select();
}
