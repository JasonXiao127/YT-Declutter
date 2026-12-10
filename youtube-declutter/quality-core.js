// Shared pure quality logic (no DOM, no chrome.* APIs, no timers).
// Loaded first in every context (isolated, MAIN, popup) so all consumers
// share one canonical implementation. Safe to require() from Node tests.
(function () {
    'use strict';

    var QUALITY_DEFAULT = 'hd1080';
    var QUALITY_OPTIONS = [
        { value: 'tiny', label: '144p' },
        { value: 'small', label: '240p' },
        { value: 'medium', label: '360p' },
        { value: 'large', label: '480p' },
        { value: 'hd720', label: '720p' },
        { value: 'hd1080', label: '1080p' },
        { value: 'hd1440', label: '1440p' },
        { value: 'hd2160', label: '2160p (4K)' },
        { value: 'hd4320', label: '4320p (8K)' },
        { value: 'highest', label: 'Highest available' }
    ];
    var QUALITY_VALUES = QUALITY_OPTIONS.map(function (o) { return o.value; });

    // Player-facing ladder, descending (best first). hd2880 (5K) included
    // because it appears in getAvailableQualityLevels() on some uploads.
    // highres (YouTube's 8K alias) is normalized to hd4320, so it needs no
    // separate ORDER entry. This intentionally differs from the user-facing
    // allowlist above (which has no highres/hd2880 as settings).
    var ORDER = ['hd4320', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
    var HEIGHT = { highres: 4320, hd4320: 4320, hd2880: 2880, hd2160: 2160, hd1440: 1440, hd1080: 1080, hd720: 720, large: 480, medium: 360, small: 240, tiny: 144 };
    var PREMIUM_RE = /\d{3,4}p?\d{0,3}\s*(premium|enhanced)/i;

    function sanitizeQuality(value) {
        return (typeof value === 'string' && QUALITY_VALUES.indexOf(value) !== -1)
            ? value
            : QUALITY_DEFAULT;
    }

    function normalizeLevel(level) {
        // highres is YouTube's alias for 8K in some responses.
        if (level === 'highres') return 'hd4320';
        return level;
    }

    function resolveTarget(target, levels) {
        var normLevels = levels.map(normalizeLevel);
        // Return the raw token the player actually offered, never the
        // normalized ORDER token: 'highres' (YouTube's 8K alias) normalizes
        // to 'hd4320', which may not be in levels at all.
        if (target === 'highest') return levels[0];
        var normTarget = normalizeLevel(target);
        var idx = ORDER.indexOf(normTarget);
        if (idx === -1) return levels[0];
        for (var i = idx; i < ORDER.length; i++) {
            var at = normLevels.indexOf(ORDER[i]);
            if (at !== -1) return levels[at];
        }
        // Nothing at or below target: fall back to lowest available.
        return levels[levels.length - 1];
    }

    function findPremiumLabel(qualityData, resolved) {
        if (!Array.isArray(qualityData)) return null;
        var normResolved = normalizeLevel(resolved);
        var targetHeight = HEIGHT[normResolved] || 0;
        for (var i = 0; i < qualityData.length; i++) {
            var q = qualityData[i];
            if (!q || typeof q.qualityLabel !== 'string') continue;
            if (q.isPlayable === false) continue;
            var qNorm = normalizeLevel(q.quality);
            if (qNorm !== normResolved) continue;
            if (PREMIUM_RE.test(q.qualityLabel)) return q.qualityLabel;
        }
        // Fallback: any playable Premium label at the same height.
        for (var j = 0; j < qualityData.length; j++) {
            var q2 = qualityData[j];
            if (!q2 || typeof q2.qualityLabel !== 'string') continue;
            if (q2.isPlayable === false) continue;
            if (!PREMIUM_RE.test(q2.qualityLabel)) continue;
            var h = parseInt(q2.qualityLabel, 10);
            if (h === targetHeight) return q2.qualityLabel;
        }
        return null;
    }

    function isPremiumCandidate(resolved) {
        return (HEIGHT[normalizeLevel(resolved)] || 0) >= 1080;
    }

    // Live/premiere/archive state from player metadata. Returns true/false
    // when the response has a definitive boolean, or null when it does not.
    // Ended streams have isLiveContent === true but no videoDetails.isLive;
    // their microformat's liveBroadcastDetails.isLiveNow is the authoritative
    // "is this still live" signal.
    function liveFromMetadata(videoDetails, microformat) {
        if (videoDetails && typeof videoDetails.isLive === 'boolean') {
            return videoDetails.isLive;
        }
        var details = microformat && microformat.playerMicroformatRenderer &&
            microformat.playerMicroformatRenderer.liveBroadcastDetails;
        if (details && typeof details.isLiveNow === 'boolean') {
            return details.isLiveNow;
        }
        return null;
    }

    // Pure generation guard for the Premium menu flight (unit-tested):
    // a flight whose generation no longer matches the current one must
    // abort before touching the player UI.
    function isStaleAttempt(attemptGen, currentGen) {
        return typeof attemptGen === 'number' && attemptGen !== currentGen;
    }

    // Pure late-read merge decision (unit-tested): keys with a newer
    // externally delivered value must not be overwritten by a stale full
    // read started before the change.
    function decideApplyKeys(statesExternalSeen, qualityAuthoritativeSeen) {
        return {
            applyStates: !statesExternalSeen,
            applyQuality: !qualityAuthoritativeSeen
        };
    }

    var CORE = {
        QUALITY_DEFAULT: QUALITY_DEFAULT,
        QUALITY_OPTIONS: QUALITY_OPTIONS,
        QUALITY_VALUES: QUALITY_VALUES,
        ORDER: ORDER,
        HEIGHT: HEIGHT,
        PREMIUM_RE: PREMIUM_RE,
        sanitizeQuality: sanitizeQuality,
        normalizeLevel: normalizeLevel,
        resolveTarget: resolveTarget,
        findPremiumLabel: findPremiumLabel,
        isPremiumCandidate: isPremiumCandidate,
        liveFromMetadata: liveFromMetadata,
        isStaleAttempt: isStaleAttempt,
        decideApplyKeys: decideApplyKeys
    };

    try {
        globalThis.YT_DCLTR_QUALITY_CORE = CORE;
    } catch (err) { /* ignore */ }
    // Back-compat globals for consumers that read them directly.
    try {
        if (typeof globalThis.YT_DCLTR_QUALITY_DEFAULT !== 'string') {
            globalThis.YT_DCLTR_QUALITY_DEFAULT = QUALITY_DEFAULT;
        }
        if (!Array.isArray(globalThis.YT_DCLTR_QUALITY_OPTIONS)) {
            globalThis.YT_DCLTR_QUALITY_OPTIONS = QUALITY_OPTIONS;
        }
        if (!Array.isArray(globalThis.YT_DCLTR_QUALITY_VALUES)) {
            globalThis.YT_DCLTR_QUALITY_VALUES = QUALITY_VALUES;
        }
    } catch (err) { /* ignore */ }
    try {
        if (typeof module !== 'undefined' && module.exports) module.exports = CORE;
    } catch (err) { /* ignore */ }
})();
