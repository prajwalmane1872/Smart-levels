// Enhanced TradingView JavaScript with Multiple Charts and Premium Indicators

class EnhancedTradingApp {
    constructor() {
        this.chartSymbols = [];        // per-chart symbol (index 0 => chart 1)
        this.activeChartIndex = 1;     // selected chart pane (1-based)
 
        this.charts = new Map();
        this.indicators = new Map();
        this.currentLayout = 1;
        this.currentSymbol = 'NVDA';
        this.currentTimeframe = '1d';
        this.autoUpdateInterval = null;
        this.isLoading = false;
        this.activeIndicators = {
            ema: true,
            sma: false,
            rsi: true,
            macd: false,
            bb: false,
            pivot: true
        };
        
        this.init();
    }

    init() {
        this.setupEventListeners();
        this.initializeCharts();
        this.loadWatchlist();
        setTimeout(() => {
            this.fetchDataForAllCharts();
            this.startAutoUpdate();
        }, 500);
    }

    setupEventListeners() {
        // Layout buttons
        document.querySelectorAll('.layout-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const layout = parseInt(e.target.dataset.layout);
                this.changeLayout(layout);
            });
        });

        // Theme toggle
        document.getElementById('themeToggle')?.addEventListener('click', () => {
            this.toggleTheme();
        });

        // Symbol and timeframe controls
        document.getElementById('fetchData')?.addEventListener('click', () => {
            this.fetchDataForAllCharts();
        });

        document.getElementById('ticker')?.addEventListener('change', (e) => {
            this.currentSymbol = e.target.value.toUpperCase();
            this.fetchDataForAllCharts();
        });

        document.getElementById('ticker')?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.currentSymbol = e.target.value.toUpperCase();
                this.fetchDataForAllCharts();
            }
        });

        document.getElementById('timeframe')?.addEventListener('change', (e) => {
            this.currentTimeframe = e.target.value;
            this.fetchDataForAllCharts();
        });

        // Auto-update toggle
        document.getElementById('autoUpdate')?.addEventListener('change', (e) => {
            if (e.target.checked) {
                this.startAutoUpdate();
            } else {
                this.stopAutoUpdate();
            }
        });

        // Indicator toggles with parameter updates
        ['ema', 'sma', 'rsi', 'macd', 'bb', 'pivot'].forEach(indicator => {
            const checkbox = document.getElementById(`${indicator}Indicator`);
            if (checkbox) {
                checkbox.addEventListener('change', (e) => {
                    this.activeIndicators[indicator] = e.target.checked;
                    this.updateIndicators();
                });
            }
        });

        // Parameter changes
        ['emaPeriod', 'smaPeriod', 'rsiPeriod'].forEach(paramId => {
            const input = document.getElementById(paramId);
            if (input) {
                input.addEventListener('change', () => {
                    if (this.activeIndicators[paramId.replace('Period', '')]) {
                        this.fetchDataForAllCharts();
                    }
                });
            }
        });

        // Window resize
        window.addEventListener('resize', () => {
            this.resizeAllCharts();
        });
    }

    changeLayout(layout) {
        if (this.currentLayout === layout) return;
        
        this.currentLayout = layout;
        
        // Update active button
        document.querySelectorAll('.layout-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        document.querySelector(`[data-layout="${layout}"]`)?.classList.add('active');
        
        // Update grid class
        const container = document.getElementById('chartsContainer');
        if (container) {
            container.className = `chart-grid grid-${layout} h-[calc(100vh-180px)]`;
            
            // Clear existing charts
            this.clearAllCharts();
            container.innerHTML = '';
            
            // Create new chart elements
            for (let i = 1; i <= layout; i++) {
                const chartItem = this.createChartElement(i);
                container.appendChild(chartItem);
            }
            
            // Initialize charts with a delay to ensure DOM is ready
            setTimeout(() => {
                this.initializeCharts();
                this.fetchDataForAllCharts();
            }, 100);
        }
    }

   createChartElement(index) {
    const chartItem = document.createElement('div');
    chartItem.className = 'chart-item';
    chartItem.id = `chart-${index}`;
    chartItem.dataset.index = index;
    chartItem.innerHTML = `
        <div class="chart-header">
            <div class="flex items-center gap-2">
                <span id="symbol-${index}" class="font-bold">${this.currentSymbol}</span>
                <span class="text-xs opacity-70">${this.currentTimeframe.toUpperCase()}</span>
            </div>
            <div class="flex items-center gap-2">
                <span id="price-${index}" class="font-mono">$0.00</span>
                <span id="change-${index}" class="text-xs">0.00%</span>
            </div>
        </div>
        <div class="chart-container flex-1" id="chartDiv-${index}"></div>
    `;

    // click a chart to make it the "active" pane
    chartItem.addEventListener('click', () => {
        this.setActiveChart(index);
    });

    return chartItem;
}


    setActiveChart(index) {
    // remove highlight from all
    document.querySelectorAll('.chart-item').forEach(el => el.classList.remove('chart-active'));
    // add highlight to the selected one
    const el = document.getElementById(`chart-${index}`);
    if (el) el.classList.add('chart-active');
    this.activeChartIndex = index;
}


    clearAllCharts() {
        this.charts.forEach((chartData) => {
            if (chartData.chart) {
                chartData.chart.remove();
            }
        });
        this.charts.clear();
        this.indicators.clear();
    }

    initializeCharts() {
        const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark';
        
        for (let i = 1; i <= this.currentLayout; i++) {
            const chartDiv = document.getElementById(`chartDiv-${i}`);
            if (!chartDiv) continue;

            try {
                const chartOptions = this.getChartOptions(isDarkMode, chartDiv);
                const chart = LightweightCharts.createChart(chartDiv, chartOptions);
                
                // Add candlestick series
                const candlestickSeries = chart.addSeries(LightweightCharts.CandlestickSeries, {
                    upColor: '#26a69a',
                    downColor: '#ef5350',
                    borderVisible: false,
                    wickUpColor: '#26a69a',
                    wickDownColor: '#ef5350',
                });

                this.charts.set(i, {
                    chart: chart,
                    candlestick: candlestickSeries,
                    series: new Map()
                });

                // Initialize indicator series
                this.initializeIndicatorSeries(i);
            } catch (error) {
                console.error(`Error initializing chart ${i}:`, error);
            }
        }
    }

    getChartOptions(isDarkMode, chartDiv) {
        return {
            layout: {
                background: { type: 'solid', color: isDarkMode ? '#1f2937' : 'white' },
                textColor: isDarkMode ? '#f3f4f6' : '#1f2937',
                fontFamily: 'Inter, sans-serif',
            },
            grid: {
                vertLines: {
                    color: isDarkMode ? 'rgba(55, 65, 81, 0.5)' : 'rgba(229, 231, 235, 0.8)',
                    style: 1,
                },
                horzLines: {
                    color: isDarkMode ? 'rgba(55, 65, 81, 0.5)' : 'rgba(229, 231, 235, 0.8)',
                    style: 1,
                },
            },
            crosshair: {
                mode: LightweightCharts.CrosshairMode.Normal,
                vertLine: {
                    color: isDarkMode ? 'rgba(156, 163, 175, 0.5)' : 'rgba(75, 85, 99, 0.3)',
                    width: 1,
                    style: 2,
                },
                horzLine: {
                    color: isDarkMode ? 'rgba(156, 163, 175, 0.5)' : 'rgba(75, 85, 99, 0.3)',
                    width: 1,
                    style: 2,
                },
            },
            timeScale: {
                borderColor: isDarkMode ? '#374151' : '#e5e7eb',
                timeVisible: true,
                secondsVisible: false,
            },
            rightPriceScale: {
                borderColor: isDarkMode ? '#374151' : '#e5e7eb',
                scaleMargins: {
                    top: 0.05,
                    bottom: 0.1,
                },
            },
            width: chartDiv.clientWidth,
            height: Math.max(chartDiv.clientHeight - 40, 200),
        };
    }

    initializeIndicatorSeries(chartIndex) {
        const chartData = this.charts.get(chartIndex);
        if (!chartData) return;

        const { chart } = chartData;
        const series = new Map();

        try {
            // EMA Series
            series.set('ema', chart.addLineSeries({
                color: '#2196F3',
                lineWidth: 2,
                title: 'EMA',
                visible: this.activeIndicators.ema
            }));

            // SMA Series  
            series.set('sma', chart.addLineSeries({
                color: '#FF9800',
                lineWidth: 2,
                title: 'SMA',
                visible: this.activeIndicators.sma
            }));

            // Bollinger Bands
            series.set('bb_upper', chart.addLineSeries({
                color: 'rgba(156, 39, 176, 0.5)',
                lineWidth: 1,
                title: 'BB Upper',
                visible: this.activeIndicators.bb
            }));
            
            series.set('bb_middle', chart.addLineSeries({
                color: 'rgba(156, 39, 176, 0.8)',
                lineWidth: 1,
                title: 'BB Middle',
                visible: this.activeIndicators.bb
            }));
            
            series.set('bb_lower', chart.addLineSeries({
                color: 'rgba(156, 39, 176, 0.5)',
                lineWidth: 1,
                title: 'BB Lower',
                visible: this.activeIndicators.bb
            }));

            // Pivot Points
            series.set('pivot', chart.addLineSeries({
                color: '#FFEB3B',
                lineWidth: 2,
                lineStyle: 2, // dashed
                title: 'Pivot',
                visible: this.activeIndicators.pivot
            }));

            series.set('r1', chart.addLineSeries({
                color: '#F44336',
                lineWidth: 1,
                lineStyle: 2,
                title: 'R1',
                visible: this.activeIndicators.pivot
            }));

            series.set('r2', chart.addLineSeries({
                color: '#E91E63',
                lineWidth: 1,
                lineStyle: 2,
                title: 'R2',
                visible: this.activeIndicators.pivot
            }));

            series.set('s1', chart.addLineSeries({
                color: '#4CAF50',
                lineWidth: 1,
                lineStyle: 2,
                title: 'S1',
                visible: this.activeIndicators.pivot
            }));

            series.set('s2', chart.addLineSeries({
                color: '#8BC34A',
                lineWidth: 1,
                lineStyle: 2,
                title: 'S2',
                visible: this.activeIndicators.pivot
            }));

            chartData.series = series;
        } catch (error) {
            console.error(`Error initializing indicator series for chart ${chartIndex}:`, error);
        }
    }

    async fetchDataForAllCharts() {
        if (this.isLoading) return;
        
        this.isLoading = true;
        this.showLoadingIndicator(true);

        const emaPeriod = document.getElementById('emaPeriod')?.value || 20;
        const rsiPeriod = document.getElementById('rsiPeriod')?.value || 14;
        const smaPeriod = document.getElementById('smaPeriod')?.value || 50;

        try {
            const response = await fetch(`/api/data/${this.currentSymbol}/${this.currentTimeframe}/${emaPeriod}/${rsiPeriod}/${smaPeriod}`);
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            const data = await response.json();

            if (data.error) {
                console.error('API Error:', data.error);
                this.showErrorNotification(`Error: ${data.error}`);
                return;
            }

            // Update all charts with the same data
            for (let i = 1; i <= this.currentLayout; i++) {
                this.updateChart(i, data);
            }

            this.showSuccessNotification('Charts updated successfully');

        } catch (error) {
            console.error('Error fetching data:', error);
            this.showErrorNotification(`Failed to fetch data: ${error.message}`);
        } finally {
            this.isLoading = false;
            this.showLoadingIndicator(false);
        }
    }

    updateChart(chartIndex, data) {
        const chartData = this.charts.get(chartIndex);
        if (!chartData || !data.candlestick) return;

        const { candlestick, series } = chartData;

        try {
            // Update candlestick data
            candlestick.setData(data.candlestick);

            // Update indicators
            if (data.indicators) {
                Object.entries(data.indicators).forEach(([indicator, indicatorData]) => {
                    const seriesInstance = series.get(indicator);
                    if (seriesInstance && indicatorData && indicatorData.length > 0) {
                        seriesInstance.setData(indicatorData);
                    }
                });
            }

            // Update pivot points
            if (data.pivots && this.activeIndicators.pivot && data.pivots.length > 0) {
                ['pivot', 'r1', 'r2', 's1', 's2'].forEach(level => {
                    const seriesInstance = series.get(level);
                    if (seriesInstance) {
                        const pivotData = data.pivots.map(pivot => ({
                            time: pivot.time,
                            value: pivot[level]
                        })).filter(item => !isNaN(item.value));
                        
                        if (pivotData.length > 0) {
                            seriesInstance.setData(pivotData);
                        }
                    }
                });
            }

            // Update price display
            this.updatePriceDisplay(chartIndex, data.candlestick);

        } catch (error) {
            console.error(`Error updating chart ${chartIndex}:`, error);
        }
    }

    updatePriceDisplay(chartIndex, candlestickData) {
        const priceElement = document.getElementById(`price-${chartIndex}`);
        const changeElement = document.getElementById(`change-${chartIndex}`);
        const symbolElement = document.getElementById(`symbol-${chartIndex}`);
        
        if (candlestickData && candlestickData.length > 0) {
            const lastCandle = candlestickData[candlestickData.length - 1];
            const firstCandle = candlestickData[0];
            
            const currentPrice = lastCandle.close;
            const openPrice = firstCandle.open;
            const change = currentPrice - openPrice;
            const changePercent = ((change / openPrice) * 100);
            
            if (priceElement) priceElement.textContent = `$${currentPrice.toFixed(2)}`;
            if (changeElement) {
                changeElement.textContent = `${changePercent >= 0 ? '+' : ''}${changePercent.toFixed(2)}%`;
                changeElement.className = `text-xs ${changePercent >= 0 ? 'price-positive' : 'price-negative'}`;
            }
            if (symbolElement) symbolElement.textContent = this.currentSymbol;
        }
    }

    updateIndicators() {
        // Update visibility of all indicator series
        for (let i = 1; i <= this.currentLayout; i++) {
            const chartData = this.charts.get(i);
            if (!chartData) continue;

            const { series } = chartData;
            
            Object.entries(this.activeIndicators).forEach(([indicator, isActive]) => {
                if (indicator === 'bb') {
                    // Handle Bollinger Bands (3 series)
                    ['bb_upper', 'bb_middle', 'bb_lower'].forEach(bbSeries => {
                        const seriesInstance = series.get(bbSeries);
                        if (seriesInstance) {
                            seriesInstance.applyOptions({ visible: isActive });
                        }
                    });
                } else if (indicator === 'pivot') {
                    // Handle Pivot Points (5 series)
                    ['pivot', 'r1', 'r2', 's1', 's2'].forEach(pivotSeries => {
                        const seriesInstance = series.get(pivotSeries);
                        if (seriesInstance) {
                            seriesInstance.applyOptions({ visible: isActive });
                        }
                    });
                } else {
                    // Handle single series indicators
                    const seriesInstance = series.get(indicator);
                    if (seriesInstance) {
                        seriesInstance.applyOptions({ visible: isActive });
                    }
                }
            });
        }
        
        // Refresh data to show/hide indicators
        this.fetchDataForAllCharts();
    }

    resizeAllCharts() {
        this.charts.forEach((chartData, index) => {
            const chartDiv = document.getElementById(`chartDiv-${index}`);
            if (chartDiv && chartData.chart) {
                const width = chartDiv.clientWidth;
                const height = Math.max(chartDiv.clientHeight - 40, 200);
                chartData.chart.resize(width, height);
            }
        });
    }

    toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'light' ? 'dark' : 'light';
        
        document.documentElement.setAttribute('data-theme', newTheme);
        document.body.setAttribute('data-theme', newTheme);

        // Update theme icons
        const darkIcon = document.querySelector('.dark-icon');
        const lightIcon = document.querySelector('.light-icon');

        if (newTheme === 'dark') {
            darkIcon?.classList.remove('hidden');
            lightIcon?.classList.add('hidden');
        } else {
            darkIcon?.classList.add('hidden');
            lightIcon?.classList.remove('hidden');
        }

        // Update all charts with new theme
        this.updateChartsTheme(newTheme === 'dark');
    }

    updateChartsTheme(isDark) {
        const backgroundColor = isDark ? '#1f2937' : 'white';
        const textColor = isDark ? '#f3f4f6' : '#1f2937';
        const gridColor = isDark ? 'rgba(55, 65, 81, 0.5)' : 'rgba(229, 231, 235, 0.8)';
        const borderColor = isDark ? '#374151' : '#e5e7eb';

        this.charts.forEach((chartData) => {
            if (chartData.chart) {
                chartData.chart.applyOptions({
                    layout: {
                        background: { type: 'solid', color: backgroundColor },
                        textColor: textColor,
                    },
                    grid: {
                        vertLines: { color: gridColor },
                        horzLines: { color: gridColor },
                    },
                    rightPriceScale: { borderColor: borderColor },
                    timeScale: { borderColor: borderColor },
                });
            }
        });
    }

    startAutoUpdate() {
        const frequencyInput = document.getElementById('updateFrequency');
        const autoUpdateCheckbox = document.getElementById('autoUpdate');
        
        if (!autoUpdateCheckbox?.checked) return;
        
        const frequency = (frequencyInput?.value || 30) * 1000;
        
        this.stopAutoUpdate(); // Clear any existing interval
        
        this.autoUpdateInterval = setInterval(() => {
            if (autoUpdateCheckbox.checked) {
                this.fetchDataForAllCharts();
            }
        }, frequency);
    }

    stopAutoUpdate() {
        if (this.autoUpdateInterval) {
            clearInterval(this.autoUpdateInterval);
            this.autoUpdateInterval = null;
        }
    }

    showLoadingIndicator(show) {
        const indicator = document.querySelector('.loading-indicator');
        if (indicator) {
            if (show) {
                indicator.classList.remove('hidden');
            } else {
                indicator.classList.add('hidden');
            }
        }
    }

    showErrorNotification(message) {
        console.error(message);
        // You can implement toast notifications here
    }

    showSuccessNotification(message) {
        console.log(message);
        // You can implement toast notifications here
    }

    async loadWatchlist() {
        const watchlistContainer = document.getElementById('watchlist');
        const watchlistItems = document.getElementById('watchlistItems');
        
        if (!watchlistContainer || !watchlistItems) return;
        
        // Check if add symbol form already exists and remove it
        const existingForm = document.getElementById('add-symbol-form');
        if (existingForm) {
            existingForm.remove();
        }
        
        // Create the add symbol form at the top
        const addForm = document.createElement('div');
        addForm.id = 'add-symbol-form';
        addForm.className = 'mb-3 p-3 bg-base-200 rounded-lg';
        addForm.innerHTML = `
            <div class="flex gap-2">
                <input type="text" id="newSymbol" placeholder="Add symbol (e.g., AAPL)" class="input input-bordered input-sm flex-1" maxlength="10">
                <button class="btn btn-sm btn-primary" id="addSymbolBtn">Add</button>
            </div>
            <div id="symbolError" class="text-error text-xs mt-1 hidden"></div>
        `;
        
        // Insert form before the watchlist items
        watchlistContainer.insertBefore(addForm, watchlistItems);
        
        // Add event listeners
        const addBtn = document.getElementById('addSymbolBtn');
        const newSymbolInput = document.getElementById('newSymbol');
        
        addBtn?.addEventListener('click', () => this.addSymbol());
        newSymbolInput?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.addSymbol();
            }
        });
        
        // Load symbols from API
        try {
            const response = await fetch('/api/symbols');
            if (!response.ok) throw new Error('Failed to fetch watchlist');
            
            const symbolsData = await response.json();
            watchlistItems.innerHTML = '';
            
            if (symbolsData.length === 0) {
                watchlistItems.innerHTML = `
                    <div class="text-center py-4 opacity-60">
                        <p class="text-sm">No symbols in watchlist</p>
                        <p class="text-xs mt-1">Add symbols above to get started</p>
                    </div>
                `;
                return;
            }
            
            symbolsData.forEach(symbolData => {
                const item = document.createElement('div');
                item.className = 'bg-base-200 hover:bg-base-300 rounded-lg p-3 cursor-pointer transition-all duration-200 border border-transparent hover:border-primary';
                
                const price = symbolData.price ? symbolData.price.toFixed(2) : 'N/A';
                const changePercent = symbolData.change ? symbolData.change.toFixed(2) : 0;
                const isPositive = changePercent > 0;
                const changeClass = isPositive ? 'text-success' : (changePercent < 0 ? 'text-error' : 'text-neutral');
                const changeIcon = isPositive ? '▲' : (changePercent < 0 ? '▼' : '●');
                
                item.innerHTML = `
                    <div class="flex justify-between items-center">
                        <div class="flex-1">
                            <div class="font-bold text-sm">${symbolData.symbol}</div>
                            <div class="text-xs opacity-60 truncate">${symbolData.name || 'No description'}</div>
                        </div>
                        <div class="text-right ml-2">
                            <div class="font-mono text-sm">$${price}</div>
                            <div class="${changeClass} text-xs flex items-center justify-end gap-1">
                                <span class="text-[10px]">${changeIcon}</span>
                                <span>${Math.abs(changePercent).toFixed(2)}%</span>
                            </div>
                        </div>
                    </div>
                `;
                
                item.addEventListener('click', () => {
                    const tickerInput = document.getElementById('ticker');
                    if (tickerInput) {
                        tickerInput.value = symbolData.symbol;
                        this.currentSymbol = symbolData.symbol;
                        this.fetchDataForAllCharts();
                        
                        // Visual feedback
                        document.querySelectorAll('.watchlist-item-active').forEach(el => 
                            el.classList.remove('watchlist-item-active')
                        );
                        item.classList.add('watchlist-item-active', 'border-primary');
                    }
                });
                
                watchlistItems.appendChild(item);
            });
            
        } catch (error) {
            console.error('Error loading watchlist:', error);
            watchlistItems.innerHTML = `
                <div class="text-center py-4 text-error">
                    <p class="text-sm">Error loading watchlist</p>
                    <button class="btn btn-xs btn-outline mt-2" onclick="window.tradingApp.loadWatchlist()">
                        Retry
                    </button>
                </div>
            `;
        }
    }

    async addSymbol() {
        const symbolInput = document.getElementById('newSymbol');
        const symbolError = document.getElementById('symbolError');
        const addBtn = document.getElementById('addSymbolBtn');
        
        if (!symbolInput || !symbolError || !addBtn) return;
        
        const symbol = symbolInput.value.trim().toUpperCase();
        
        // Clear previous error
        symbolError.classList.add('hidden');
        symbolError.textContent = '';
        
        if (!symbol) {
            symbolError.textContent = 'Please enter a symbol';
            symbolError.classList.remove('hidden');
            symbolInput.focus();
            return;
        }
        
        // Show loading state
        const originalText = addBtn.textContent;
        addBtn.textContent = 'Adding...';
        addBtn.disabled = true;
        
        try {
            const response = await fetch('/api/symbols', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ symbol: symbol })
            });
            
            const data = await response.json();
            
            if (!response.ok || data.error) {
                throw new Error(data.error || 'Failed to add symbol');
            }
            
            // Success
            symbolInput.value = '';
            symbolError.classList.add('hidden');
            await this.loadWatchlist(); // Refresh the watchlist
            
        } catch (error) {
            symbolError.textContent = error.message || 'Error adding symbol';
            symbolError.classList.remove('hidden');
        } finally {
            addBtn.textContent = originalText;
            addBtn.disabled = false;
        }
    }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    // Set initial theme based on system preference
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = prefersDark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    
    // Initialize app
    try {
        window.tradingApp = new EnhancedTradingApp();
        console.log('TradingView Enhanced App initialized successfully');
    } catch (error) {
        console.error('Failed to initialize app:', error);
    }
});

// Handle page visibility changes to pause/resume updates
document.addEventListener('visibilitychange', () => {
    if (window.tradingApp) {
        if (document.hidden) {
            window.tradingApp.stopAutoUpdate();
        } else {
            window.tradingApp.startAutoUpdate();
        }
    }
});