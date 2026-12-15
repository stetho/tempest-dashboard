// ── Units ─────────────────────────────────────────────────────
// The API always returns UK units: °C, mph, mb, mm, miles. This converts
// for display only. The choice is kept in the browser; the server sets the
// default with DEFAULT_UNITS (uk, us or metric).
//
// Elements opt in with data attributes in index.html:
//   data-kind="temp"  on a value element: set() converts the number
//   data-unit="temp"  on a unit label: replaced with the unit symbol
// Free text passed to set() is converted by pattern (e.g. "4.2°C", "12 mph").

const Units = (() => {
    const SYSTEMS = {
        uk:     { temp: '°C', wind: 'mph',  pressure: 'mb',   rain: 'mm', distance: 'miles' },
        us:     { temp: '°F', wind: 'mph',  pressure: 'inHg', rain: 'in', distance: 'miles' },
        metric: { temp: '°C', wind: 'km/h', pressure: 'hPa',  rain: 'mm', distance: 'km' },
    };
    const NAMES = { uk: 'UK', us: 'US', metric: 'Metric' };

    // kind -> [dimension, converter(base value) per symbol]
    const KM_PER_MILE = 1.609344;
    const INHG_PER_MB = 0.0295300;
    const CONVERT = {
        temp:          { '°C': v => v, '°F': v => v * 9 / 5 + 32 },
        tempdelta:     { '°C': v => v, '°F': v => v * 9 / 5 },
        wind:          { 'mph': v => v, 'km/h': v => v * KM_PER_MILE },
        pressure:      { 'mb': v => v, 'hPa': v => v, 'inHg': v => v * INHG_PER_MB },
        pressuredelta: { 'mb': v => v, 'hPa': v => v, 'inHg': v => v * INHG_PER_MB },
        pressurerate:  { 'mb': v => v, 'hPa': v => v, 'inHg': v => v * INHG_PER_MB },
        rain:          { 'mm': v => v, 'in': v => v / 25.4 },
        rainrate:      { 'mm': v => v, 'in': v => v / 25.4 },
        distance:      { 'miles': v => v, 'km': v => v * KM_PER_MILE },
    };
    const DIMENSION = {
        temp: 'temp', tempdelta: 'temp', wind: 'wind',
        pressure: 'pressure', pressuredelta: 'pressure', pressurerate: 'pressure',
        rain: 'rain', rainrate: 'rain', distance: 'distance',
    };
    const DECIMALS = {
        '°C': 1, '°F': 1, 'mph': 1, 'km/h': 1, 'mb': 1, 'hPa': 1, 'inHg': 2,
        'mm': 1, 'in': 2, 'miles': 1, 'km': 1,
    };

    let system = 'uk';

    function load() {
        const fallback = document.body.dataset.defaultUnits || 'uk';
        let saved = null;
        try { saved = localStorage.getItem('units'); } catch (e) { /* storage blocked */ }
        system = SYSTEMS[saved] ? saved : (SYSTEMS[fallback] ? fallback : 'uk');
    }

    function choose(name) {
        if (!SYSTEMS[name]) return;
        system = name;
        try { localStorage.setItem('units', name); } catch (e) { /* storage blocked */ }
    }

    function symbol(kind) {
        const s = SYSTEMS[system][DIMENSION[kind]];
        return s === undefined ? '' : s;
    }

    function label(kind) {
        const s = symbol(kind);
        if (kind === 'pressurerate') return `${s}/hr`;
        if (kind === 'rainrate') return `${s}/hr`;
        return s;
    }

    function convert(kind, value) {
        if (value === null || value === undefined || value === '') return value;
        const n = Number(value);
        if (Number.isNaN(n)) return value;
        return CONVERT[kind][symbol(kind)](n);
    }

    function decimals(kind) {
        if (kind === 'pressurerate' && system === 'us') return 3;
        return DECIMALS[symbol(kind)] ?? 1;
    }

    // Number as display text, no unit
    function format(kind, value) {
        const v = convert(kind, value);
        return typeof v === 'number' ? v.toFixed(decimals(kind)) : v;
    }

    // "+1.3°F" style, for differences
    function signed(kind, value) {
        const v = convert(kind, value);
        if (typeof v !== 'number') return v;
        return `${v > 0 ? '+' : ''}${v.toFixed(decimals(kind))}${label(kind) === '°C' || label(kind) === '°F' ? '' : ' '}${label(kind)}`;
    }

    // Rewrite UK units inside free text. Only kinds whose symbol differs
    // from UK are touched, so already-converted text is never converted twice.
    const NUM = '([+-]?\\d+(?:\\.\\d+)?)';
    const PATTERNS = [
        [new RegExp(`${NUM}\\s?°C`, 'g'),            m => (m.startsWith('+') ? 'tempdelta' : 'temp')],
        [new RegExp(`${NUM}\\s?mb/hr`, 'g'),         () => 'pressurerate'],
        [new RegExp(`${NUM}\\s?mb\\b`, 'g'),          () => 'pressure'],
        [new RegExp(`${NUM}\\s?mm/hr`, 'g'),         () => 'rainrate'],
        [new RegExp(`${NUM}\\s?mm\\b`, 'g'),          () => 'rain'],
        [new RegExp(`${NUM}\\s?mph\\b`, 'g'),         () => 'wind'],
        [new RegExp(`${NUM}\\s?miles?\\b`, 'g'),      () => 'distance'],
    ];

    function localiseText(text) {
        if (system === 'uk' || typeof text !== 'string') return text;
        let out = text;
        for (const [re, kindOf] of PATTERNS) {
            out = out.replace(re, (whole, num) => {
                const kind = kindOf(num);
                if (symbol(kind) === SYSTEMS.uk[DIMENSION[kind]]) return whole;
                const v = convert(kind, parseFloat(num));
                const sign = num.startsWith('+') && v > 0 ? '+' : '';
                const unit = label(kind);
                const space = unit.startsWith('°') ? '' : ' ';
                return `${sign}${v.toFixed(decimals(kind))}${space}${unit}`;
            });
        }
        return out;
    }

    function applyLabels() {
        document.querySelectorAll('[data-unit]').forEach(el => {
            el.textContent = label(el.dataset.unit);
        });
        const select = document.getElementById('units-select');
        if (select) select.value = system;
    }

    return { load, choose, label, convert, format, signed, localiseText, applyLabels,
             get system() { return system; }, NAMES };
})();
