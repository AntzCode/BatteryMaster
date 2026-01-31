$(document).ready(function() {
    loadDashboardData();
    $('#logout').click(function() {
        window.location.href = '/logout';
    });
    setActiveNav();
});

function setActiveNav() {
    const currentPath = window.location.pathname.split('/').pop() || 'index.html';
    $('#main-nav .nav-link').removeClass('active');
    $(`#main-nav a[href="${currentPath}"]`).addClass('active');
    if (currentPath === 'index.html') {
        $('#main-nav a[href="index.html"]').addClass('active');
    }
}

function loadDashboardData() {
    $.when(
        $.get('/api/cells'),
        $.get('/api/batteries'),
        $.get('/api/banks')
    ).done(function(cellsData, batteriesData, banksData) {
        const cells = cellsData[0];
        const batteries = batteriesData[0] || [];
        const banks = banksData[0] || [];

        // Total Cells
        $('#total-cells').text(cells.length.toLocaleString());
    
        // Batteries Built
        $('#batteries-built').text(batteries.length.toLocaleString());
    
        // Cells Available: stage 4 and not usedInBattery
        const availableCells = cells.filter(c => parseInt(c.stage || 0) === 4 && !c.usedInBattery);
        $('#cells-available').text(availableCells.length.toLocaleString());

        // Total Capacity (Wh from mWh)
        const totalWh = cells.reduce((sum, c) => sum + (parseFloat(c.capacityMwh || 0) / 1000), 0);
        $('#total-capacity').text(totalWh.toLocaleString() + ' Wh');

        // Available Capacity (Wh from mWh)
        const availableWh = availableCells.reduce((sum, c) => sum + (parseFloat(c.capacityMwh || 0) / 1000), 0);
        $('#available-capacity').text(availableWh.toLocaleString() + ' Wh');

        // Unique banks with cell counts
        const bankMap = {};
        cells.forEach(c => {
            const b = c.bank || 'legacy';
            bankMap[b] = (bankMap[b] || 0) + 1;
        });
        const allBanks = [...banks, ...Object.keys(bankMap).filter(b => !banks.includes(b))].sort();
        let banksHtml = '';
        allBanks.forEach(bank => {
            const count = bankMap[bank] || 0;
            banksHtml += `<li class="bank-card"><a href="cell-testing.html?bank=${encodeURIComponent(bank)}"><span class="bank-name">${bank}</span><span class="bank-count">${count.toLocaleString()}</span></a></li>`;
        });
        $('#banks-list').html(banksHtml || '<li class="bank-card no-banks">No banks</li>');

        // Banks count
        const totalBanks = allBanks.length;
        $('#total-banks').text(totalBanks.toLocaleString());

        // Recent Batteries
        const recentBatteries = batteries
            .sort((a, b) => new Date(b.createdDate || 0) - new Date(a.createdDate || 0))
            .slice(0, 5);
        let recentHtml = '';
        recentBatteries.forEach(bat => {
            const s = bat.series || 1;
            const p = bat.parallel || 1;
            const totalMwh = bat.groups ? bat.groups.reduce((sum, g) => sum + g.totalMwh, 0) : bat.cells.reduce((sum, c) => sum + parseFloat(c.capacityMwh || 0), 0);
            const totalWh = totalMwh / 1000;
            recentHtml += `<li><a href="battery-builder.html?battery=${bat.id}">${bat.name}</a> (${s}S${p}P, ${totalWh.toLocaleString()} Wh)</li>`;
        });
        $('#recent-batteries').html(recentHtml || '<li>No recent batteries</li>');

        // Make entire li clickable by triggering link click
        $('#recent-batteries').off('click', 'li').on('click', 'li:has(a)', function(e) {
            if (!$(e.target).is('a')) {
                $(this).find('a').get(0).click();
            }
        });
    }).fail(function() {
        $('#dashboard-stats .stat-value').text('Error loading data');
    });
}