'use strict';
// Profiles: schema validation, built-ins, import/export compatibility, and
// future-release tolerance for new/unknown toggle keys.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const EXT = path.join(__dirname, '..', 'youtube-declutter');

function loadAll() {
  for (const name of ['quality-core.js', 'features.js', 'profiles.js']) {
    delete require.cache[require.resolve(path.join(EXT, name))];
  }
  delete globalThis.YT_DCLTR_QUALITY_CORE;
  delete globalThis.YT_DCLTR_FEATURES;
  delete globalThis.YT_DCLTR_DEFAULTS;
  delete globalThis.YT_DCLTR_PROFILES;
  require(path.join(EXT, 'quality-core.js'));
  require(path.join(EXT, 'features.js'));
  require(path.join(EXT, 'profiles.js'));
  return {
    profiles: globalThis.YT_DCLTR_PROFILES,
    features: globalThis.YT_DCLTR_FEATURES,
    defaults: globalThis.YT_DCLTR_DEFAULTS,
  };
}

describe('built-in profiles', () => {
  it('ships Default, Monk Mode, Clean Watch, and Minimal as full snapshots', () => {
    const { profiles, features, defaults } = loadAll();
    const builtins = profiles.getBuiltinProfiles();
    const names = builtins.map((p) => p.name);
    assert.deepEqual(names, ['Default', 'Monk Mode', 'Clean Watch', 'Minimal']);
    const keys = features.map((f) => f.key).sort();
    for (const profile of builtins) {
      assert.equal(profile.schema, profiles.SCHEMA_ID);
      assert.equal(profile.settings.toggles !== undefined, true);
      assert.deepEqual(Object.keys(profile.settings.toggles).sort(), keys, `${profile.name} must cover every toggle`);
    }
    const byName = Object.fromEntries(builtins.map((p) => [p.name, p]));
    for (const key of keys) {
      assert.equal(byName.Default.settings.toggles[key], defaults[key], `Default.${key}`);
    }
    assert.equal(byName['Monk Mode'].settings.toggles.monk_mode, true);
    assert.equal(byName['Clean Watch'].settings.toggles.recommended, true);
    assert.equal(byName['Clean Watch'].settings.toggles.playlist_panel, true);
    assert.equal(byName['Clean Watch'].settings.toggles.autoplay_off, true);
    assert.equal(byName.Minimal.settings.toggles.home_feed, true);
    assert.equal(byName.Minimal.settings.toggles.home_to_subs, true);
    assert.equal(byName.Minimal.settings.toggles.sidebar_subs_only, true);
  });

  it('exposes built-in names and reserved-name checks case-insensitively', () => {
    const { profiles } = loadAll();
    assert.deepEqual(profiles.getBuiltinNames(), ['Default', 'Monk Mode', 'Clean Watch', 'Minimal']);
    assert.equal(profiles.isBuiltinName(' default '), true);
    assert.equal(profiles.isBuiltinName('MY PROFILE'), false);
  });
});

describe('profile schema and validation', () => {
  it('builds and round-trips a full JSON profile', () => {
    const { profiles, defaults } = loadAll();
    const states = { ...defaults, shorts: false, home_feed: true, recommended: true };
    const built = profiles.buildProfile({
      name: '  Study   Mode ',
      states,
      quality: 'hd720',
      appVersion: '10.9.0',
    });
    assert.equal(built.schema, 'yt-declutter-profile');
    assert.equal(built.schemaVersion, 1);
    assert.equal(built.name, 'Study Mode');
    assert.equal(built.createdWith, '10.9.0');
    assert.equal(built.settings.toggles.shorts, false);
    assert.equal(built.settings.toggles.home_feed, true);
    assert.equal(built.settings.toggles.recommended, true);
    assert.equal(built.settings.default_quality, 'hd720');

    const parsed = profiles.parseProfileFile(JSON.stringify(built), 'fallback');
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.profile, built);
    assert.deepEqual(parsed.ignoredToggles, []);
    assert.deepEqual(parsed.invalidToggles, []);
    assert.equal(parsed.qualityAdjusted, false);
  });

  it('fills missing toggles from defaults and ignores unknown/invalid keys safely', () => {
    const { profiles, defaults } = loadAll();
    const raw = [
      '{',
      '"schema":"yt-declutter-profile","schemaVersion":1,"name":"Mixed",',
      '"createdWith":"99.0.0",',
      '"settings":{"default_quality":"bogus","toggles":{',
      '"shorts":false,',
      '"future_toggle":true,',
      '"__proto__":{"polluted":true},',
      '"comments":"not-a-boolean",',
      '"future_safe_key":false',
      '}}}'
    ].join('');
    const result = profiles.parseProfileFile(raw, 'fallback');
    assert.equal(result.ok, true);
    assert.equal(result.profile.settings.toggles.shorts, false);
    assert.equal(result.profile.settings.toggles.comments, defaults.comments);
    assert.equal(result.profile.settings.toggles.future_toggle, undefined);
    assert.deepEqual(new Set(result.ignoredToggles), new Set(['future_toggle', '__proto__', 'future_safe_key']));
    assert.deepEqual(result.invalidToggles, ['comments']);
    assert.equal(result.profile.settings.default_quality, 'hd1080');
    assert.equal(result.qualityAdjusted, true);
    assert.equal({}.polluted, undefined);
    assert.equal(Object.prototype.polluted, undefined);
  });

  it('rejects malformed files, wrong schemas, and newer schema versions', () => {
    const { profiles } = loadAll();
    assert.equal(profiles.parseProfileFile('{not json', 'x').ok, false);
    assert.equal(profiles.validateProfile(null, 'x').ok, false);
    assert.match(profiles.validateProfile({ schema: 'other', schemaVersion: 1 }, 'x').error, /Not a YouTube Declutter profile/);
    const newer = profiles.validateProfile({
      schema: 'yt-declutter-profile',
      schemaVersion: 2,
      name: 'Future',
      settings: { toggles: {}, default_quality: 'hd1080' },
    }, 'x');
    assert.equal(newer.ok, false);
    assert.match(newer.error, /newer than supported/);
    for (const badVersion of [0, -1, 1.5, '1', null]) {
      const res = profiles.validateProfile({
        schema: 'yt-declutter-profile',
        schemaVersion: badVersion,
        settings: { toggles: {} },
      }, 'x');
      assert.equal(res.ok, false, `schemaVersion ${badVersion} must fail`);
    }
    for (const badSettings of [undefined, null, [], 'x']) {
      const res = profiles.validateProfile({
        schema: 'yt-declutter-profile',
        schemaVersion: 1,
        settings: badSettings,
      }, 'x');
      assert.equal(res.ok, false);
    }
    const badToggles = profiles.validateProfile({
      schema: 'yt-declutter-profile',
      schemaVersion: 1,
      settings: { toggles: [] },
    }, 'x');
    assert.equal(badToggles.ok, false);
  });

  it('sanitizes names, dedupes names, and caps stored profile lists', () => {
    const { profiles, defaults } = loadAll();
    assert.equal(profiles.sanitizeName('  a\t\n  b  '), 'a b');
    assert.ok(profiles.sanitizeName('x'.repeat(100)).length <= profiles.MAX_NAME_LENGTH);
    assert.equal(profiles.sanitizeName('   '), '');
    assert.equal(profiles.uniqueName('Study', ['study', 'STUDY (2)']), 'Study (3)');
    assert.equal(profiles.slugify('My Study / 2026'), 'my-study-2026');

    const valid = profiles.buildProfile({ name: 'A', states: defaults, quality: 'hd1080' });
    const duplicate = profiles.buildProfile({ name: 'a', states: defaults, quality: 'hd1080' });
    const builtNameClash = profiles.buildProfile({ name: 'default', states: defaults, quality: 'hd1080' });
    const list = profiles.normalizeProfileList(
      [valid, duplicate, builtNameClash, { broken: true }],
      profiles.getBuiltinNames()
    );
    assert.equal(list.length, 3);
    assert.deepEqual(list.map((p) => p.name), ['A', 'a (2)', 'default (2)']);

    const many = Array.from({ length: profiles.MAX_SAVED_PROFILES + 10 }, (_, i) =>
      profiles.buildProfile({ name: `P${i}`, states: defaults, quality: 'hd1080' })
    );
    assert.equal(profiles.normalizeProfileList(many, []).length, profiles.MAX_SAVED_PROFILES);

    const missing = profiles.validateProfile({
      schema: 'yt-declutter-profile',
      schemaVersion: 1,
      name: '',
      settings: { toggles: {} },
    }, 'Imported file');
    assert.equal(missing.ok, true);
    assert.equal(missing.profile.name, 'Imported file');
  });
});
