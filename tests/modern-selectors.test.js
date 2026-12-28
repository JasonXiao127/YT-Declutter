'use strict';
// Guards for the 2025/2026 YouTube DOM sweep. These selectors were verified
// against the live desktop UI (home, search, watch, channel, subscriptions).
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const EXT = path.join(__dirname, '..', 'youtube-declutter');
const read = (name) => fs.readFileSync(path.join(EXT, name), 'utf8');

function loadFeatures() {
  delete require.cache[require.resolve(path.join(EXT, 'features.js'))];
  delete globalThis.YT_DCLTR_FEATURES;
  delete globalThis.YT_DCLTR_DEFAULTS;
  require(path.join(EXT, 'features.js'));
  return {
    features: globalThis.YT_DCLTR_FEATURES,
    defaults: globalThis.YT_DCLTR_DEFAULTS,
  };
}

function selectorsFor(features, key) {
  const feature = features.find((f) => f.key === key);
  assert.ok(feature, `${key} must exist`);
  return feature.selectors || [];
}

describe('modern YouTube selectors', () => {
  it('hides current Shorts lockups and search Shorts shelves', () => {
    const { features } = loadFeatures();
    const selectors = selectorsFor(features, 'shorts');
    assert.ok(selectors.includes('ytm-shorts-lockup-view-model-v2'));
    assert.ok(selectors.includes('grid-shelf-view-model:has(ytm-shorts-lockup-view-model-v2)'));
    assert.ok(selectors.includes('grid-shelf-view-model:has(a[href^="/shorts/"])'));
  });

  it('matches modern radio/Mix URLs, not just RDMM', () => {
    const { features } = loadFeatures();
    const selectors = selectorsFor(features, 'mixes');
    assert.ok(selectors.some((s) => s.includes('a[href*="list=RD"]')));
    assert.ok(selectors.includes('ytd-rich-item-renderer:has(a[href*="list=RD"])'));
  });

  it('hides masthead v3 ads and the whole page-top ad layout', () => {
    const { features } = loadFeatures();
    const selectors = selectorsFor(features, 'ads_playables');
    assert.ok(selectors.includes('ytd-video-masthead-ad-v3-renderer'));
    assert.ok(selectors.includes('ytd-page-top-ad-layout-renderer'));
  });

  it('hides the Ask YouTube search chip and top-bar Ask button', () => {
    const { features } = loadFeatures();
    const selectors = selectorsFor(features, 'ai_search');
    assert.ok(selectors.includes('yt-chip-cloud-chip-renderer[chip-style="STYLE_AI_MODE_CHIP"]'));
    assert.ok(selectors.some((s) => s.includes('ytd-masthead button[aria-label^="Ask"')));
  });

  it('hides AI summaries on watch pages and in search results', () => {
    const { features } = loadFeatures();
    const selectors = selectorsFor(features, 'ai_summary');
    assert.ok(selectors.includes('#below [has-video-summary]'));
    assert.ok(selectors.includes('[has-video-summary]'));
    assert.ok(selectors.includes('video-summary-content-view-model'));
    assert.ok(selectors.includes('video-summary-content-view-model-wiz'));
  });

  it('has a default-on Community Posts toggle with feed, tab, and shortcut cover', () => {
    const { features, defaults } = loadFeatures();
    const selectors = selectorsFor(features, 'community_posts');
    assert.equal(defaults.community_posts, true);
    assert.ok(selectors.includes('ytd-rich-section-renderer:has(ytd-post-renderer)'));
    assert.ok(selectors.includes('grid-shelf-view-model:has(ytd-post-renderer)'));
    assert.ok(selectors.includes('ytd-shelf-renderer:has(ytd-post-renderer)'));
    assert.ok(selectors.includes('ytd-shelf-renderer:has(ytd-backstage-post-renderer)'));
    assert.ok(selectors.includes('ytd-browse:has(yt-tab-shape[tab-title="posts" i]) ytd-backstage-items'));
    // Bare renderer rules would blank a direct /post/<id> page (the whole
    // post is one renderer there); feed/tab containers must cover instead.
    assert.ok(!selectors.includes('ytd-post-renderer'), 'no bare post renderer (blanks /post/ pages)');
    assert.ok(!selectors.includes('ytd-backstage-post-renderer'), 'no bare backstage renderer');
    assert.ok(!selectors.includes('ytd-backstage-items'), 'no bare backstage container (blanks /post/ pages)');
    assert.ok(selectors.includes('yt-tab-shape[tab-title="posts" i]'));
    assert.ok(selectors.some((s) => s.includes('a[aria-label="community" i]')));
  });

  it('has a default-on Most Relevant shelf toggle for subscriptions', () => {
    const { features, defaults } = loadFeatures();
    const selectors = selectorsFor(features, 'most_relevant');
    assert.equal(defaults.most_relevant, true);
    assert.ok(selectors.some((s) => s.includes('page-subtype="subscriptions"')));
    assert.ok(selectors.some((s) => s.includes('elements-per-row="3"')));
  });

  it('collapses the empty watch sidebar when recommended is hidden', () => {
    const content = read('content.js');
    assert.match(content, /LAYOUT_CSS/);
    assert.match(content, /dcltr-show-recommended[^\n]*#secondary/);
    assert.ok(content.includes('#playlist:not([hidden])'));
    assert.ok(content.includes('ytd-live-chat-frame'));
  });

  it('has a default-on watch-page Ask toggle covering YouChat', () => {
    const { features, defaults } = loadFeatures();
    const selectors = selectorsFor(features, 'watch_ask');
    assert.equal(defaults.watch_ask, true);
    assert.ok(selectors.includes('yt-video-description-youchat-section-view-model'));
    assert.ok(selectors.some((s) => s.includes('button[aria-label="Ask" i]')));
    assert.ok(selectors.some((s) => s.includes('you-chat-entrypoint-button')));
    // The quick-action bar also holds Like/Dislike/Share: hide only the
    // YouChat entrypoint inside it, never the bar container itself.
    assert.ok(!selectors.includes('yt-player-quick-action-buttons:has(.you-chat-entrypoint-button)'), 'must not hide the whole quick-action bar');
    assert.ok(selectors.includes('yt-player-quick-action-buttons .you-chat-entrypoint-button'));
  });

  it('hides related-video filter chips with Category Chips', () => {
    const { features } = loadFeatures();
    assert.ok(selectorsFor(features, 'category_chips').includes('yt-related-chip-cloud-renderer'));
  });

  it('covers Report history and YouTube Labs sidebar sections', () => {
    const { features } = loadFeatures();
    const selectors = selectorsFor(features, 'guide_sections');
    assert.ok(selectors.some((s) => s.includes('a[href="/reporthistory"]')));
    assert.ok(selectors.some((s) => s.includes('a[href^="/labs"]')));
  });

  it('covers shopping shelf, in-player product promos, description extras, and the Hype action', () => {
    const { features } = loadFeatures();
    const merch = selectorsFor(features, 'merch_and_fundraising');
    assert.ok(merch.includes('#shopping-timely-shelf'));
    assert.ok(merch.includes('.ytp-suggested-action-badge'));
    assert.ok(merch.includes('.ytp-featured-product-price-when-promotion-text-enabled'));
    // "Watch on YouTube / Buy" movie & show purchase card in the sidebar.
    assert.ok(merch.includes('ytd-tvfilm-offer-module-renderer'));
    const extras = selectorsFor(features, 'description_extras');
    assert.ok(extras.includes('#below how-this-was-made-section-view-model'));
    assert.ok(extras.includes('#below yt-video-attributes-section-view-model'));
    assert.ok(selectorsFor(features, 'video_action_buttons').some((s) => s.includes('aria-label*="hype" i')));
  });

  it('Monk Mode locks all three new toggles', () => {
    const { features } = loadFeatures();
    const monk = features.find((f) => f.key === 'monk_mode');
    assert.equal(monk.preset.community_posts, true);
    assert.equal(monk.preset.most_relevant, true);
    assert.equal(monk.preset.watch_ask, true);
  });

  it('never hides the merged 2026 guide section that holds Home and Subscriptions', () => {
    const { features } = loadFeatures();
    const guide = selectorsFor(features, 'guide_sections');
    const subs = selectorsFor(features, 'sidebar_subs_only');
    for (const s of guide) {
      if (s.startsWith('ytd-guide-section-renderer:')) {
        assert.ok(s.includes(':not(:has(a[href="/"]))'), `guide section rule must exclude the main section: ${s}`);
        assert.ok(s.includes(':not(:has(a[href^="/feed/subscriptions"]))'), `guide section rule must exclude the main section: ${s}`);
      }
    }
    for (const s of subs) {
      if (s.includes('ytd-guide-section-renderer') && !s.includes('> #items >')) {
        assert.ok(s.includes(':not(:has(a[href^="/feed/subscriptions"]))'), `sidebar section rule must keep the subscriptions section: ${s}`);
      }
    }
    // The 2026 More from YouTube collapsible wrapper lives inside the main
    // section, so it must be hidden as a wrapper rather than by section.
    assert.ok(guide.some((s) => s.startsWith('ytd-guide-collapsible-section-entry-renderer:has(')));
    assert.ok(subs.some((s) => s.startsWith('#guide-content ytd-guide-collapsible-section-entry-renderer:has(')));
  });

  it('hides in-feed ad wrappers instead of leaving empty grid cells', () => {
    const { features } = loadFeatures();
    const selectors = selectorsFor(features, 'ads_playables');
    assert.ok(selectors.includes('ytd-rich-item-renderer:has(> ytd-ad-slot-renderer)'));
    assert.ok(selectors.includes('ytd-rich-item-renderer:has(> ytd-in-feed-ad-layout-renderer)'));
  });

  it('hides the 2026 channel banner and header Join/Community actions', () => {
    const { features } = loadFeatures();
    const extras = selectorsFor(features, 'channel_page_extras');
    assert.ok(extras.includes('yt-video-banner-view-model'));
    assert.ok(extras.includes('yt-image-banner-view-model'));
    assert.ok(extras.includes('.ytPageHeaderViewModelVideoBannerSpacer'));
    assert.ok(extras.includes('#page-header-banner-sizer'));
    assert.ok(selectorsFor(features, 'join_button').some((s) => s.includes('button[aria-label*="join this channel" i]')));
    assert.ok(selectorsFor(features, 'community_posts').some((s) => s.includes('yt-flexible-actions-view-model > div:has(a[aria-label="community" i])')));
  });

  it('covers button-view-model action buttons and is-news shelves', () => {
    const { features } = loadFeatures();
    const actions = selectorsFor(features, 'video_action_buttons');
    assert.ok(actions.some((s) => s.startsWith('#below button-view-model:has(button[aria-label*="clip" i])')));
    assert.ok(selectorsFor(features, 'watch_ask').some((s) => s.includes('button-view-model:has(button[aria-label="Ask" i])')));
    const news = selectorsFor(features, 'top_news');
    assert.ok(news.includes('ytd-rich-shelf-renderer[is-news]'));
    assert.ok(news.includes('ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-news])'));
  });

  it('hides 2026 text-title news shelves and new in-player ad overlays', () => {
    const { features } = loadFeatures();
    const news = selectorsFor(features, 'top_news');
    const textNews = news.find((s) => s.includes('yt-formatted-string#subtitle:not(:empty)'));
    assert.ok(textNews, 'must match plain-text-title news shelves via their non-empty subtitle');
    assert.ok(textNews.startsWith('ytd-browse[page-subtype="home"] '), 'scoped to home feed so subscriptions shelves stay independent');
    assert.ok(textNews.includes(':not([is-shorts])'), 'must not swallow Shorts shelves');
    assert.ok(textNews.includes(':not(:has(ytd-post-renderer))'), 'must not swallow posts shelves');
    const ads = selectorsFor(features, 'ads_playables');
    assert.ok(ads.includes('.ytp-ad-player-overlay-layout__ad-info-container'));
    assert.ok(ads.includes('.ytp-ad-player-overlay-layout__player-card-container'));
    assert.ok(ads.includes('.ytp-ad-avatar-lockup-card'));
    // Never hide the whole overlay layout: that also holds the skip button.
    assert.ok(!ads.includes('.ytp-ad-player-overlay-layout'), 'ad overlay wrapper owns skip/preview controls');
  });
});
