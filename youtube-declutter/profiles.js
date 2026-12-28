// Canonical profile schema + built-in presets. Loaded by popup.html after
// features.js/quality-core.js and before popup.js. Pure helpers are exposed
// on globalThis for node --test coverage.
(function () {
    'use strict';

    const SCHEMA_ID = 'yt-declutter-profile';
    const SCHEMA_VERSION = 1;
    const MAX_NAME_LENGTH = 60;
    const MAX_SAVED_PROFILES = 50;
    const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

    const QCORE = (typeof globalThis.YT_DCLTR_QUALITY_CORE === 'object' && globalThis.YT_DCLTR_QUALITY_CORE)
        ? globalThis.YT_DCLTR_QUALITY_CORE
        : null;
    const QUALITY_DEFAULT = (QCORE && typeof QCORE.QUALITY_DEFAULT === 'string')
        ? QCORE.QUALITY_DEFAULT
        : ((typeof globalThis.YT_DCLTR_QUALITY_DEFAULT === 'string')
            ? globalThis.YT_DCLTR_QUALITY_DEFAULT
            : 'hd1080');
    const QUALITY_VALUES = (QCORE && Array.isArray(QCORE.QUALITY_VALUES))
        ? QCORE.QUALITY_VALUES
        : (Array.isArray(globalThis.YT_DCLTR_QUALITY_VALUES)
            ? globalThis.YT_DCLTR_QUALITY_VALUES
            : ['tiny', 'small', 'medium', 'large', 'hd720', 'hd1080', 'hd1440', 'hd2160', 'hd4320', 'highest']);
    const FEATURES = Array.isArray(globalThis.YT_DCLTR_FEATURES) ? globalThis.YT_DCLTR_FEATURES : [];
    const DEFAULTS = (globalThis.YT_DCLTR_DEFAULTS && typeof globalThis.YT_DCLTR_DEFAULTS === 'object')
        ? globalThis.YT_DCLTR_DEFAULTS
        : Object.fromEntries(FEATURES.map(feature => [
            feature.key,
            feature.behavior ? !!feature.defaultEnabled : feature.defaultHidden !== false
        ]));

    const KNOWN_KEYS = FEATURES
        .map((feature) => feature && feature.key)
        .filter((key) => typeof key === 'string' && /^[a-z0-9_]+$/.test(key) && !FORBIDDEN_KEYS.has(key));

    // Built-in definitions are overrides on top of current DEFAULTS so a
    // future release adding a toggle automatically gives it its default in
    // every built-in profile.
    const BUILTIN_DEFS = [
        {
            name: 'Default',
            description: 'Factory defaults',
            toggles: {}
        },
        {
            name: 'Monk Mode',
            description: 'Locked-down search/subscriptions preset',
            toggles: { monk_mode: true }
        },
        {
            name: 'Clean Watch',
            description: 'Keeps the home feed; hides up-next, queue, and autoplay',
            toggles: { recommended: true, playlist_panel: true, autoplay_off: true }
        },
        {
            name: 'Minimal',
            description: 'No home feed, no up-next, subscriptions-only sidebar',
            toggles: {
                home_feed: true,
                home_to_subs: true,
                recommended: true,
                sidebar_subs_only: true,
                autoplay_off: true,
                playlist_panel: true
            }
        }
    ];

    function isSafeKey(key) {
        return typeof key === 'string' && /^[a-z0-9_]+$/.test(key) && !FORBIDDEN_KEYS.has(key);
    }

    function sanitizeQuality(value) {
        if (QCORE && typeof QCORE.sanitizeQuality === 'function') {
            try {
                return QCORE.sanitizeQuality(value);
            } catch (err) { /* fall through */ }
        }
        return (typeof value === 'string' && QUALITY_VALUES.indexOf(value) !== -1)
            ? value
            : QUALITY_DEFAULT;
    }

    function sanitizeName(value) {
        if (typeof value !== 'string') return '';
        let name = value
            .replace(/[\u0000-\u001f\u007f]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (name.length > MAX_NAME_LENGTH) name = name.slice(0, MAX_NAME_LENGTH).trim();
        return name;
    }

    function uniqueName(base, existingNames) {
        const clean = sanitizeName(base) || 'Profile';
        const taken = new Set();
        for (const name of existingNames || []) {
            const lower = sanitizeName(name).toLowerCase();
            if (lower) taken.add(lower);
        }
        if (!taken.has(clean.toLowerCase())) return clean;
        for (let n = 2; n < 10000; n++) {
            const suffix = ` (${n})`;
            const stem = clean.slice(0, Math.max(1, MAX_NAME_LENGTH - suffix.length)).trimEnd();
            const candidate = stem + suffix;
            if (!taken.has(candidate.toLowerCase())) return candidate;
        }
        return clean;
    }

    function slugify(value) {
        const slug = sanitizeName(value)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        return slug || 'profile';
    }

    function buildProfile(options) {
        const opts = options && typeof options === 'object' ? options : {};
        const src = (opts.states && typeof opts.states === 'object') ? opts.states : {};
        const toggles = {};
        for (const key of KNOWN_KEYS) {
            toggles[key] = (typeof src[key] === 'boolean') ? src[key] : !!DEFAULTS[key];
        }
        return {
            schema: SCHEMA_ID,
            schemaVersion: SCHEMA_VERSION,
            name: sanitizeName(opts.name) || 'Profile',
            createdWith: (typeof opts.appVersion === 'string') ? opts.appVersion.slice(0, 40) : '',
            settings: {
                toggles,
                default_quality: sanitizeQuality(opts.quality)
            }
        };
    }

    function migrateProfile(raw) {
        // Future schema migrations plug in here, keyed by source version.
        // v1 is current, so there is nothing to upgrade yet.
        return raw;
    }

    function validateProfile(raw, fallbackName) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { ok: false, error: 'Profile file must be a JSON object.' };
        }
        if (raw.schema !== SCHEMA_ID) {
            return { ok: false, error: 'Not a YouTube Declutter profile (missing or invalid schema).' };
        }
        if (!Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1) {
            return { ok: false, error: 'Profile schemaVersion must be a positive integer.' };
        }
        if (raw.schemaVersion > SCHEMA_VERSION) {
            return {
                ok: false,
                error: `Profile uses schemaVersion ${raw.schemaVersion}, newer than supported (${SCHEMA_VERSION}). Update the extension first.`
            };
        }
        let source = raw;
        if (raw.schemaVersion < SCHEMA_VERSION) {
            source = migrateProfile(raw);
            if (!source) {
                return { ok: false, error: `Profile schemaVersion ${raw.schemaVersion} could not be migrated.` };
            }
        }
        const settings = source.settings;
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
            return { ok: false, error: 'Profile settings must be an object.' };
        }
        const rawToggles = settings.toggles;
        if (!rawToggles || typeof rawToggles !== 'object' || Array.isArray(rawToggles)) {
            return { ok: false, error: 'Profile settings.toggles must be an object.' };
        }

        const known = new Set(KNOWN_KEYS);
        const ignoredToggles = [];
        const invalidToggles = [];
        const toggles = {};
        for (const key of KNOWN_KEYS) {
            if (Object.prototype.hasOwnProperty.call(rawToggles, key) && typeof rawToggles[key] === 'boolean') {
                toggles[key] = rawToggles[key];
            } else {
                if (Object.prototype.hasOwnProperty.call(rawToggles, key)) invalidToggles.push(key);
                toggles[key] = !!DEFAULTS[key];
            }
        }
        for (const key of Object.keys(rawToggles)) {
            if (!known.has(key) || FORBIDDEN_KEYS.has(key)) ignoredToggles.push(key);
        }

        const rawQuality = settings.default_quality;
        const quality = sanitizeQuality(rawQuality);
        const qualityAdjusted = rawQuality !== undefined && rawQuality !== quality;
        const name = sanitizeName(source.name) || sanitizeName(fallbackName) || 'Imported profile';

        const profile = {
            schema: SCHEMA_ID,
            schemaVersion: SCHEMA_VERSION,
            name,
            createdWith: (typeof source.createdWith === 'string') ? source.createdWith.slice(0, 40) : '',
            settings: {
                toggles,
                default_quality: quality
            }
        };
        return { ok: true, profile, ignoredToggles, invalidToggles, qualityAdjusted };
    }

    function parseProfileFile(text, fallbackName) {
        let raw;
        try {
            raw = JSON.parse(String(text));
        } catch (err) {
            return { ok: false, error: 'Profile file is not valid JSON.' };
        }
        return validateProfile(raw, fallbackName);
    }

    function getBuiltinProfiles() {
        return BUILTIN_DEFS.map((def) => {
            const profile = buildProfile({
                name: def.name,
                states: { ...DEFAULTS, ...def.toggles },
                quality: QUALITY_DEFAULT,
                appVersion: ''
            });
            profile.description = def.description;
            profile.builtIn = true;
            return profile;
        });
    }

    function getBuiltinNames() {
        return BUILTIN_DEFS.map((def) => def.name);
    }

    function isBuiltinName(name) {
        const clean = sanitizeName(name).toLowerCase();
        return BUILTIN_DEFS.some((def) => sanitizeName(def.name).toLowerCase() === clean);
    }

    function normalizeProfileList(rawList, reservedNames) {
        if (!Array.isArray(rawList)) return [];
        const taken = [];
        for (const name of reservedNames || []) {
            const clean = sanitizeName(name);
            if (clean) taken.push(clean);
        }
        const out = [];
        for (const item of rawList) {
            if (out.length >= MAX_SAVED_PROFILES) break;
            const result = validateProfile(item, item && item.name);
            if (!result.ok) continue;
            let profile = result.profile;
            const finalName = uniqueName(profile.name, taken);
            if (finalName !== profile.name) {
                profile = { ...profile, name: finalName };
            }
            taken.push(profile.name);
            out.push(profile);
        }
        return out;
    }

    globalThis.YT_DCLTR_PROFILES = {
        SCHEMA_ID,
        SCHEMA_VERSION,
        MAX_NAME_LENGTH,
        MAX_SAVED_PROFILES,
        sanitizeName,
        sanitizeQuality,
        uniqueName,
        slugify,
        buildProfile,
        validateProfile,
        parseProfileFile,
        getBuiltinProfiles,
        getBuiltinNames,
        isBuiltinName,
        normalizeProfileList
    };
})();
