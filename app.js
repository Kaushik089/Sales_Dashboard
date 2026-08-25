// Phase 6: Connect Supabase to Frontend
const SUPABASE_URL = 'https://ockcoekjzowvjzsykurx.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_74EaJ5kInDBfnX_a-JtIOw_cnLiFD_O';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// DOM Elements
const datePicker = document.getElementById('date-picker');
const kpiRevenue = document.getElementById('kpi-revenue');
const kpiOrders = document.getElementById('kpi-orders');
const kpiAov = document.getElementById('kpi-aov');

// Chart Instances
let salesChart;
let productsChart;

// Format Currency
const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
};

// Phase 8: Fetch Data and Update UI
async function fetchDashboardData(date) {
    kpiRevenue.innerText = 'Loading...';
    kpiOrders.innerText = 'Loading...';
    kpiAov.innerText = 'Loading...';

    try {
        // 1. Call your custom SQL function for the KPIs!
        const { data, error } = await supabaseClient.rpc('get_sales_dashboard', { report_date: date });

        if (error) throw error;

        // 2. Update KPI Cards with LIVE Database data!
        kpiRevenue.innerText = formatCurrency(data.net_revenue);
        kpiOrders.innerText = data.total_orders;
        kpiAov.innerText = formatCurrency(data.average_order_value);

        // 3. Fetch Data for Charts
        await updateCharts(date);

    } catch (err) {
        console.error('Error fetching data:', err.message);
        kpiRevenue.innerText = 'Error';
    }
}

async function updateCharts(date) {
    const ctxSales = document.getElementById('salesChart').getContext('2d');
    const ctxProducts = document.getElementById('productsChart').getContext('2d');

    if (salesChart) salesChart.destroy();
    if (productsChart) productsChart.destroy();

    Chart.defaults.color = '#ffffff';
    Chart.defaults.borderColor = 'rgba(255,255,255,0.1)';

    const endDate = new Date(date);
    const startDate = new Date(date);
    startDate.setDate(endDate.getDate() - 6);
    
    const startStr = startDate.toISOString().split('T')[0];
    const endStr = endDate.toISOString().split('T')[0];

    const dailyRevenue = {};
    for(let i=0; i<7; i++) {
        const d = new Date(startDate);
        d.setDate(d.getDate() + i);
        dailyRevenue[d.toISOString().split('T')[0]] = 0;
    }
    const productCounts = {};

    try {
        const { data: chartData, error } = await supabaseClient.rpc('get_chart_data', { 
            start_date: startStr, 
            end_date: endStr 
        });

        if (error) throw error;

        const orders = chartData.orders;

        orders.forEach(order => {
            // Fix Date Key matching
            const dateKey = String(order.order_date_time).split('T')[0].split(' ')[0];
            const net = parseFloat(order.amount) - parseFloat(order.discount_amount || 0);
            if (dailyRevenue[dateKey] !== undefined) {
                dailyRevenue[dateKey] += net;
            }

            if (order.product_title) {
                const title = order.product_title;
                productCounts[title] = (productCounts[title] || 0) + 1;
            }
        });
    } catch (err) {
        console.error("Chart DB Error: ", err);
        
        // Let's print the EXACT error onto the screen so we can see it!
        const chartContainer = document.getElementById('salesChart').parentElement;
        chartContainer.innerHTML = `<div style="color: #ff8080; padding: 20px; font-family: monospace; background: rgba(0,0,0,0.5); border-radius: 8px;">
            <b>Database Error:</b><br>${err.message || err.toString()}<br>
            <span style="font-size: 12px; opacity: 0.7;">${JSON.stringify(err)}</span>
        </div>`;
        
        dailyRevenue[endStr] = 1000; 
        productCounts["Error loading products"] = 1;
    }

    const sortedProducts = Object.entries(productCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5); 
        
    // If no products found, provide a placeholder
    if (sortedProducts.length === 0) {
        sortedProducts.push(["No products sold", 1]);
    }

    const productLabels = sortedProducts.map(p => p[0].substring(0, 20));
    const productData = sortedProducts.map(p => p[1]);

    salesChart = new Chart(ctxSales, {
        type: 'line',
        data: {
            labels: Object.keys(dailyRevenue),
            datasets: [{
                label: 'Net Revenue ($)',
                data: Object.values(dailyRevenue),
                borderColor: '#00E5FF', // Electric Cyan
                backgroundColor: 'rgba(0, 229, 255, 0.1)',
                borderWidth: 3,
                fill: true,
                tension: 0.4
            }]
        },
        options: { 
            responsive: true, 
            maintainAspectRatio: false,
            scales: {
                x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#A1A1AA' } },
                y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#A1A1AA' } }
            },
            plugins: {
                legend: { labels: { color: '#FAFAFA' } }
            }
        }
    });

    productsChart = new Chart(ctxProducts, {
        type: 'doughnut',
        data: {
            labels: productLabels,
            datasets: [{
                data: productData,
                backgroundColor: ['#ef4444', '#f97316', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#f43f5e', '#84cc16'], // Vibrant distinctive colors!
                borderWidth: 0
            }]
        },
        options: { 
            responsive: true, 
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: '#FAFAFA' } }
            }
        }
    });
    
    // Load remaining tables with the selected date
    loadTableData(date);
}

async function loadTableData(selectedDate) {
    try {
        const { data: products } = await supabaseClient.from('products').select('*').limit(20);
        renderTable('products-table', products, ['prod_id', 'productName', 'amount', 'data_limit', 'validity']);
        renderProductsChart(products);
        
        let ordersQuery = supabaseClient.from('orders').select('*');
        
        // Filter orders by the selected date if provided
        if (selectedDate) {
            let start = new Date(selectedDate);
            let end = new Date(start);
            end.setDate(end.getDate() + 1);
            ordersQuery = ordersQuery.gte('order_date_time', start.toISOString()).lt('order_date_time', end.toISOString());
        }
        
        const { data: orders, error: ordersError } = await ordersQuery.order('order_date_time', { ascending: false }).limit(30);
        
        if (ordersError) {
            document.getElementById('orders-table').innerHTML = `<tbody><tr><td style="color:red; text-align:center;">Error: ${ordersError.message}</td></tr></tbody>`;
            return;
        }
        
        // Filter columns for the table to keep it readable, using whatever keys exist
        let orderKeys = [];
        if (orders && orders.length > 0) {
            orderKeys = Object.keys(orders[0]).filter(k => ['id', 'order_id', 'amount', 'discount_amount', 'product_id', 'created_at', 'order_date_time'].includes(k));
        }
        
        renderTable('orders-table', orders, orderKeys);
        renderOrdersChart(orders);
    } catch(err) {
        console.error(err);
    }
}

function renderProductsChart(products) {
    if (!products || products.length === 0) return;
    const ctx = document.getElementById('productsTabChart').getContext('2d');
    const sorted = [...products].sort((a,b) => b.amount - a.amount).slice(0, 15);
    
    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: sorted.map(p => {
                let name = p.productName || 'Unknown';
                return name.length > 15 ? name.substring(0, 15) + '...' : name;
            }),
            datasets: [{
                label: 'Price ($)',
                data: sorted.map(p => p.amount || 0),
                backgroundColor: 'rgba(0, 229, 255, 0.5)',
                borderColor: '#00E5FF',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#A1A1AA' } },
                y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#A1A1AA' } }
            },
            plugins: { legend: { labels: { color: '#FAFAFA' } } }
        }
    });
}

function renderOrdersChart(orders) {
    if (!orders || orders.length === 0) return;
    const ctx = document.getElementById('ordersTabChart').getContext('2d');
    
    // Reverse so chronological order is left to right
    const chronological = [...orders].reverse();
    
    new Chart(ctx, {
        type: 'line',
        data: {
            labels: chronological.map(o => {
                let d = o.order_date_time || o.created_at || o.date || null;
                return d ? new Date(d).toLocaleDateString() : '';
            }),
            datasets: [{
                label: 'Order Value ($)',
                data: chronological.map(o => o.amount || o.total || o.price || 0),
                backgroundColor: 'rgba(16, 185, 129, 0.2)', // Emerald tint
                borderColor: '#10b981', // Emerald Line
                borderWidth: 2,
                fill: true,
                tension: 0.3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#A1A1AA' } },
                y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#A1A1AA' } }
            },
            plugins: { legend: { labels: { color: '#FAFAFA' } } }
        }
    });
}

function renderTable(tableId, data, columnsToShow) {
    const table = document.getElementById(tableId);
    if (!table) return;
    
    if (!data || data.length === 0) {
        table.innerHTML = '<tbody><tr><td style="text-align:center; padding: 24px; color: var(--text-muted);">No data available</td></tr></tbody>';
        return;
    }
    
    // Filter columns based on requested array, or just use first 5
    let keys = Object.keys(data[0]);
    if (columnsToShow && columnsToShow.length > 0) {
        keys = keys.filter(k => columnsToShow.includes(k) && data[0].hasOwnProperty(k));
    } else {
        keys = keys.slice(0, 5); // Fallback limit
    }
    
    let html = '<thead><tr>';
    keys.forEach(k => {
        let title = k.replace(/_/g, ' ').replace(/([A-Z])/g, ' $1').toUpperCase();
        html += `<th>${title}</th>`;
    });
    html += '</tr></thead><tbody>';
    
    data.forEach(row => {
        html += '<tr>';
        keys.forEach(k => {
            let val = row[k];
            
            if (val === null || val === undefined) {
                html += `<td><span style="color:var(--text-muted)">N/A</span></td>`;
            } else if (typeof val === 'number') {
                let percent = Math.min(100, Math.max(5, (val > 100 ? val / 10 : val * 2))); 
                html += `<td>
                    <div style="display:flex; align-items:center; gap:12px;">
                        <span style="min-width:40px; font-weight:600; color:var(--text-main);">${val}</span>
                        <div style="flex:1; max-width: 80px; height:6px; background:rgba(255,255,255,0.05); border-radius:3px; overflow:hidden;">
                            <div style="width:${percent}%; height:100%; background:var(--accent); box-shadow: 0 0 10px var(--accent-glow);"></div>
                        </div>
                    </div>
                </td>`;
            } else if (typeof val === 'boolean') {
                let color = val ? '#10b981' : '#ef4444';
                html += `<td><span style="background:${color}20; color:${color}; padding:4px 12px; border-radius:12px; font-size:12px; font-weight:600; border: 1px solid ${color}40;">${val ? 'ACTIVE' : 'INACTIVE'}</span></td>`;
            } else {
                let text = String(val);
                if (text.length > 25) text = text.substring(0, 25) + '...';
                html += `<td style="font-weight: 500;">${text}</td>`;
            }
        });
        html += '</tr>';
    });
    html += '</tbody>';
    
    table.innerHTML = html;
}

// Event Listeners
datePicker.addEventListener('change', (e) => {
    fetchDashboardData(e.target.value);
});

// Initial Load
fetchDashboardData(datePicker.value);

// View Switching Logic
const navItems = document.querySelectorAll('#sidebar-nav li');
const viewSections = document.querySelectorAll('.view-section');
const pageTitle = document.getElementById('page-title');

navItems.forEach(item => {
    item.addEventListener('click', (e) => {
        e.preventDefault();
        
        // 1. Remove active class from all nav items
        navItems.forEach(nav => nav.classList.remove('active'));
        
        // 2. Add active class to clicked item
        item.classList.add('active');
        
        // 3. Hide all views
        viewSections.forEach(view => view.classList.remove('active'));
        
        // 4. Show the targeted view
        const target = item.getAttribute('data-target');
        document.getElementById(`view-${target}`).classList.add('active');
        
        // Update header title based on view
        const titles = {
            'overview': 'Dashboard Overview',
            'products': 'Products Analytics',
            'orders': 'Recent Orders'
        };
        const titleEl = document.getElementById('header-title');
        if (titleEl) titleEl.innerText = titles[target] || 'Dashboard';
    });
});
