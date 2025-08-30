from flask import Flask, render_template, jsonify, request
import yfinance as yf
import pandas as pd
import pandas_ta as ta
from datetime import datetime, timedelta
import os
from models import db, Symbol

app = Flask(__name__)

# Configure SQLAlchemy with SQLite
basedir = os.path.abspath(os.path.dirname(__file__))
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///' + os.path.join(basedir, 'symbols.db')
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

# Initialize database
db.init_app(app)

# -------------------------------
# PIVOT POINTS CALCULATION
# -------------------------------
def calculate_pivot_points(high, low, close):
    """Calculate pivot points and support/resistance levels"""
    pivot_point = (high + low + close) / 3
    s1 = (2 * pivot_point) - high
    s2 = pivot_point - (high - low)
    s3 = low - 2 * (high - pivot_point)
    r1 = (2 * pivot_point) - low
    r2 = pivot_point + (high - low)
    r3 = high + 2 * (pivot_point - low)

    return {
        'pivot': pivot_point,
        's1': s1, 's2': s2, 's3': s3,
        'r1': r1, 'r2': r2, 'r3': r3
    }

# -------------------------------
# FETCH DATA + INDICATORS
# -------------------------------
def fetch_yahoo_data(ticker, interval, ema_period=20, rsi_period=14, sma_period=50):
    ticker_obj = yf.Ticker(ticker)
    end_date = datetime.now()

    if interval in ['1m', '5m']:
        start_date = end_date - timedelta(days=7)
    elif interval in ['15m', '60m']:
        start_date = end_date - timedelta(days=60)
    else:
        start_date = end_date - timedelta(days=365*5)

    data = ticker_obj.history(start=start_date, end=end_date, interval=interval)

    if data.empty:
        raise Exception(f"No data found for {ticker}")

    # Calculate technical indicators
    data['EMA'] = ta.ema(data['Close'], length=ema_period)
    data['SMA'] = ta.sma(data['Close'], length=sma_period)
    data['RSI'] = ta.rsi(data['Close'], length=rsi_period)

    macd_data = ta.macd(data['Close'])
    data['MACD'] = macd_data.get('MACD_12_26_9', 0)
    data['MACD_signal'] = macd_data.get('MACDs_12_26_9', 0)
    data['MACD_histogram'] = macd_data.get('MACDh_12_26_9', 0)

    bb = ta.bbands(data['Close'], length=20)
    if bb is not None:
        data['BB_upper'] = bb.get('BBU_20_2.0', data['Close'])
        data['BB_middle'] = bb.get('BBM_20_2.0', data['Close'])
        data['BB_lower'] = bb.get('BBL_20_2.0', data['Close'])
    else:
        data['BB_upper'] = data['Close']
        data['BB_middle'] = data['Close']
        data['BB_lower'] = data['Close']

    # Calculate daily pivot points from previous day's data
    pivot_data = []
    for i in range(1, len(data)):
        try:
            prev_high = data['High'].iloc[i-1]
            prev_low = data['Low'].iloc[i-1]
            prev_close = data['Close'].iloc[i-1]
            pivots = calculate_pivot_points(prev_high, prev_low, prev_close)
            pivot_data.append({
                'time': int(data.index[i].timestamp()),
                **pivots
            })
        except Exception:
            continue

    candlestick_data = [
        {
            'time': int(row.Index.timestamp()),
            'open': float(row.Open),
            'high': float(row.High),
            'low': float(row.Low),
            'close': float(row.Close),
            'volume': int(row.Volume) if hasattr(row, 'Volume') and not pd.isna(row.Volume) else 0
        }
        for row in data.itertuples()
    ]

    indicators = {
        'ema': [{'time': int(row.Index.timestamp()), 'value': float(row.EMA)}
                for row in data.itertuples() if not pd.isna(row.EMA)],
        'sma': [{'time': int(row.Index.timestamp()), 'value': float(row.SMA)}
                for row in data.itertuples() if not pd.isna(row.SMA)],
        'rsi': [{'time': int(row.Index.timestamp()), 'value': float(row.RSI) if not pd.isna(row.RSI) else 50}
                for row in data.itertuples()],
        'macd': [{'time': int(row.Index.timestamp()), 'value': float(row.MACD) if not pd.isna(row.MACD) else 0}
                 for row in data.itertuples()],
        'macd_signal': [{'time': int(row.Index.timestamp()), 'value': float(row.MACD_signal) if not pd.isna(row.MACD_signal) else 0}
                        for row in data.itertuples()],
        'bb_upper': [{'time': int(row.Index.timestamp()), 'value': float(row.BB_upper)}
                     for row in data.itertuples() if not pd.isna(row.BB_upper)],
        'bb_middle': [{'time': int(row.Index.timestamp()), 'value': float(row.BB_middle)}
                      for row in data.itertuples() if not pd.isna(row.BB_middle)],
        'bb_lower': [{'time': int(row.Index.timestamp()), 'value': float(row.BB_lower)}
                     for row in data.itertuples() if not pd.isna(row.BB_lower)]
    }

    return {
        'candlestick': candlestick_data,
        'indicators': indicators,
        'pivots': pivot_data
    }

# -------------------------------
# ROUTES
# -------------------------------
@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/data/<ticker>/<interval>')
@app.route('/api/data/<ticker>/<interval>/<int:ema_period>/<int:rsi_period>')
@app.route('/api/data/<ticker>/<interval>/<int:ema_period>/<int:rsi_period>/<int:sma_period>')
def get_data(ticker, interval, ema_period=20, rsi_period=14, sma_period=50):
    try:
        return jsonify(fetch_yahoo_data(ticker, interval, ema_period, rsi_period, sma_period))
    except Exception as e:
        print(f"Error fetching data: {e}")
        return jsonify({'error': str(e)}), 500

@app.route('/api/symbols')
def get_symbols():
    db_symbols = Symbol.query.all()
    symbol_list = [symbol.ticker for symbol in db_symbols]

    try:
        if not symbol_list:
            return jsonify([])
        tickers = yf.Tickers(' '.join(symbol_list))
        symbols_data = []
        for symbol in db_symbols:
            try:
                info = tickers.tickers[symbol.ticker].info
                symbols_data.append({
                    'id': symbol.id,
                    'symbol': symbol.ticker,
                    'price': info.get('currentPrice', info.get('regularMarketPrice', 0)),
                    'change': info.get('regularMarketChangePercent', 0),
                    'name': info.get('shortName', symbol.ticker),
                })
            except Exception:
                symbols_data.append({
                    'id': symbol.id,
                    'symbol': symbol.ticker,
                    'price': 0,
                    'change': 0,
                    'name': symbol.ticker,
                })
        return jsonify(symbols_data)
    except Exception as e:
        print(f"Error fetching quotes: {e}")
        return jsonify([{'id': s.id, 'symbol': s.ticker, 'price': 0, 'change': 0, 'name': s.ticker} for s in db_symbols])

@app.route('/api/symbols', methods=['POST'])
def add_symbol():
    data = request.json
    if not data or 'symbol' not in data:
        return jsonify({'error': 'Symbol is required'}), 400
    ticker = data['symbol'].strip().upper()
    if not ticker:
        return jsonify({'error': 'Symbol cannot be empty'}), 400
    existing = Symbol.query.filter_by(ticker=ticker).first()
    if existing:
        return jsonify({'error': 'Symbol already exists', 'symbol': existing.to_dict()}), 409
    try:
        info = yf.Ticker(ticker).info
        if not info or ('regularMarketPrice' not in info and 'currentPrice' not in info and 'previousClose' not in info):
            return jsonify({'error': 'Invalid symbol'}), 400
        symbol = Symbol(ticker=ticker, name=info.get('shortName', ticker))
        db.session.add(symbol)
        db.session.commit()
        return jsonify({'message': 'Symbol added successfully', 'symbol': symbol.to_dict()}), 201
    except Exception as e:
        return jsonify({'error': f'Error adding symbol: {str(e)}'}), 400

@app.route('/api/symbols/<int:symbol_id>', methods=['DELETE'])
def delete_symbol(symbol_id):
    symbol = Symbol.query.get_or_404(symbol_id)
    db.session.delete(symbol)
    db.session.commit()
    return jsonify({'message': 'Symbol deleted successfully'}), 200

# -------------------------------
# STARTUP - INIT DB
# -------------------------------
with app.app_context():
    db.create_all()
    if Symbol.query.count() == 0:
        default_symbols = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'TSLA', 'NVDA', 'NFLX']
        for ticker in default_symbols:
            if not Symbol.query.filter_by(ticker=ticker).first():
                db.session.add(Symbol(ticker=ticker))
        db.session.commit()
        print(f'Added {len(default_symbols)} default symbols')

# -------------------------------
# RUN APP
# -------------------------------
if __name__ == '__main__':
    app.run(debug=True)
