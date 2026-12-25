/* spell-checker: disable */
// ==UserScript==
// @name         Cage Helper
// @author       Tritium Decay
// @version      4.4.5
// @homepageURL  https://github.com/TritiumDecay/CageHelper
// @updateURL    https://raw.githubusercontent.com/TritiumDecay/CageHelper/main/TheCage.js
// @downloadURL  https://raw.githubusercontent.com/TritiumDecay/CageHelper/main/TheCage.js
// @match        http://*/*
// @match        https://*/*
// @description  Allows you to see the status of The Cage from your browser.
// @match        *://*.artstation.com/*
// @match        *://baraag.net/*
// @match        *://bsky.app/*
// @match        *://ci-en.net/*
// @match        *://ci-en.dlsite.com/*
// @match        *://*.deviantart.com/*
// @match        *://*.fanbox.cc/*
// @match        *://fantia.jp/*
// @match        *://*.hentai-foundry.com/*
// @match        *://misskey.art/*
// @match        *://misskey.design/*
// @match        *://misskey.io/*
// @match        *://nijie.info/*
// @match        *://pawoo.net/*
// @match        *://dic.pixiv.net/*
// @match        *://www.pixiv.net/*
// @match        *://reddit.com/*
// @match        *://*.reddit.com/*
// @match        *://saucenao.com/*
// @match        *://seiga.nicovideo.jp/*
// @match        *://skeb.jp/*
// @match        *://www.tinami.com/*
// @match        *://twitter.com/*
// @match        *://mobile.twitter.com/*
// @match        *://tweetdeck.twitter.com/*
// @match        *://m.weibo.cn/*
// @match        *://www.weibo.com/*
// @match        *://x.com/*
// @match        *://www.xiaohongshu.com/*
// @grant        GM_getResourceText
// @grant        GM_getResourceURL
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @grant        GM_addElement
// @require      https://cdnjs.cloudflare.com/ajax/libs/jquery/3.2.1/jquery.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/psl/1.9.0/psl.min.js
// @require      https://raw.githubusercontent.com/rafaelw/mutation-summary/421110f84178aa9e4098b38df83f727e5aea3d97/src/mutation-summary.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/underscore.js/1.9.1/underscore.js
// @resource     globe_icon https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/svgs/solid/globe.svg
// @resource     sound_icon https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/svgs/solid/volume-high.svg
// @connect      *
// @connect      127.0.0.1
// @connect      localhost
// @connect      raw.githubusercontent.com
// @connect      icons.duckduckgo.com
// @noframes
// ==/UserScript==

/* Portions adapted from Translate Pixiv Tags, distributed under the MIT License.
 * Retain its original copyright and permission notice when redistributing.
 * Upstream notice: https://github.com/evazion/translate-pixiv-tags/blob/master/LICENSE.md
 */

/* spell-checker: enable */
// cSpell:ignoreRegExp [-\.#]\w+

/* globals MutationSummary _ psl */

// @ts-expect-error - it has no exports or import but types are get correctly
/** @typedef {import("./node_modules/mutation-summary/src/mutation-summary")} */

"use strict";

/**
 * @template {string} N, T
 * @typedef {{ name: string, defValue: T, descr: string, type: N }} SettingT
 */
/**
 * @typedef {SettingT<"number", number>
 * | SettingT<"boolean", boolean>
 * | SettingT<"list", string> & { values: Record<string, string> }
 * | SettingT<"text", string>
 * } Setting
*/
/**
 * @template {Setting} S
 * @typedef {S["type"] extends "boolean" ? boolean
 * : S["type"] extends "number" ? number
 * : S["type"] extends "text" ? string
 * : S extends { values: Record<string, string> }
 * ? keyof S["values"] : never
 * } SettingType
 */

/** @satisfies {Setting[]} */
const SETTINGS_SCHEMA = /** @type {const} */([
    {
        name: "artist_name_format",
        defValue: "full",
        descr: "Artist name display format",
        type: "list",
        values: {
            full: "Full Name",
            short: "Short (✓)",
        },
    }, {
        name: "cage_api_url",
        defValue: "http://127.0.0.1:8094",
        descr: "The CAGE API base URL",
        type: "text",
    }, {
        name: "cache_lifetime",
        defValue: 60 * 5,
        descr:
            "How long, in seconds, to cache CAGE lookup results",
        type: "number",
    }, {
        name: "debug",
        defValue: false,
        descr: "Print debug messages in console",
        type: "boolean",
    }, {
        name: "show_background_cage_requests",
        defValue: false,
        descr: "Show notices for automatic CAGE lookups and sync requests",
        type: "boolean",
    },
]);

/** @typedef {typeof SETTINGS_SCHEMA[number]["name"]} SettingsNames */
/**
 * @template {SettingsNames} N
 * @typedef {Extract<typeof SETTINGS_SCHEMA[number], { name: N }>} GetSetting
 */
/**
 * @template {SettingsNames} N
 * @typedef {SettingType<GetSetting<N>>} GetSettingType
 */

const SETTINGS = {
    /**
     * @param {string} settingName
     * @param {any} value
     */
    isValid (settingName, value) {
        const setting = SETTINGS_SCHEMA.find((s) => s.name === settingName);
        if (!setting) {
            console.error(`[Cage Helper]: No setting ${settingName}`);
            return false;
        }
        switch (setting.type) {
            case "number": return Number.isInteger(value) && value > 0;
            case "list": return value in setting.values;
            case "boolean": return typeof value === "boolean";
            case "text": return typeof value === "string" && value.trim().length > 0;
            default:
                // @ts-expect-error - here `type` is `never`
                console.error(`[Cage Helper]: Unsupported type ${setting.type}`);
                return false;
        }
    },
    /**
     * @template {SettingsNames} N
     * @param {N} settingName
     * @returns {GetSettingType<N>}
     */
    get (settingName) {
        const setting = SETTINGS_SCHEMA.find((s) => s.name === settingName);
        if (!setting) {
            console.error(`[Cage Helper]: No setting ${settingName}`);
            return /** @type {never} */ (null);
        }
        const value = GM_getValue(settingName);
        if (value === undefined || !this.isValid(settingName, value)) {
            GM_setValue(settingName, setting.defValue);
            return /** @type {GetSettingType<N>} */(setting.defValue);
        }
        return value;
    },
    /**
     * @template {SettingsNames} N
     * @param {N} settingName
     * @param {GetSettingType<N>} value
     */
    set (settingName, value) {
        const setting = SETTINGS_SCHEMA.find((s) => s.name === settingName);
        if (!setting) {
            console.error(`[Cage Helper]: No setting ${settingName}`);
            return null;
        }
        if (this.isValid(settingName, value)) {
            GM_setValue(settingName, value);
            return true;
        }
        console.warn(`[Cage Helper]: Invalid value ${String(value)} for ${settingName}`);
        return false;
    },
};

/** @typedef {"g"|"s"|"q"|"e"} Rating */

/** The CAGE API base URL */
const CAGE_API_URL = SETTINGS.get("cage_api_url");
/** Whether to print an additional info into the console */
const DEBUG = SETTINGS.get("debug");
const TAG_SELECTOR = ".ex-cage-artist-tag";

/**
 * @typedef {object} TagPosition
 * @prop {($container: JQuery, $elem: JQuery) => void} insertTag Adds the tag  around the container
 * @prop {($container: JQuery) => JQuery} findTag Finds a tag around the container
 * @prop {($elem: JQuery) => JQuery} getTagContainer Get the tag's container
 */

/** @satisfies {Record<string, TagPosition>} */
const TAG_POSITIONS = {
    beforebegin: {
        insertTag: ($container, $elem) => $container.before($elem),
        findTag: ($container) => $container.prevAll(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.next(),
    },
    afterbegin: {
        insertTag: ($container, $elem) => $container.prepend($elem),
        findTag: ($container) => $container.find(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.parent(),
    },
    beforeend: {
        insertTag: ($container, $elem) => $container.append($elem),
        findTag: ($container) => $container.find(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.parent(),
    },
    afterend: {
        insertTag: ($container, $elem) => $container.after($elem),
        findTag: ($container) => $container.nextAll(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.prev(),
    },
    afterParent: {
        insertTag: ($container, $elem) => $container.parent().after($elem),
        findTag: ($container) => $container.parent().nextAll(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.prev().find("a"),
    },
};

const PROGRAM_CSS = /* CSS */`
:root, .cage-helper-theme-light, .cage-helper-theme-auto {
    --cage-helper-theme-artist: #c00004;
    --cage-helper-theme-cat-0: #0075f8;
    --cage-helper-theme-cat-1: #c00004;
    --cage-helper-theme-cat-3: #a800aa;
    --cage-helper-theme-cat-4: #00ab2c;
    --cage-helper-theme-cat-5: #fd9200;
}
.cage-helper-theme-dark {
    --cage-helper-theme-artist: #ff8a8b;
    --cage-helper-theme-cat-0: #009be6;
    --cage-helper-theme-cat-1: #ff8a8b;
    --cage-helper-theme-cat-3: #c797ff;
    --cage-helper-theme-cat-4: #35c64a;
    --cage-helper-theme-cat-5: #ead084;
}
@media (prefers-color-scheme: dark) {
    .cage-helper-theme-auto {
        --cage-helper-theme-artist: #ff8a8b;
        --cage-helper-theme-cat-0: #009be6;
        --cage-helper-theme-cat-1: #ff8a8b;
        --cage-helper-theme-cat-3: #c797ff;
        --cage-helper-theme-cat-4: #35c64a;
        --cage-helper-theme-cat-5: #ead084;
    }
}

.ex-cage-results-container {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35em;
    margin-left: 0.4em;
    padding: 0;
    border: none;
    background: none;
    vertical-align: middle;
}

.ex-cage-artist-full {
    display: inline-block;
    margin: 0;
}

.ex-cage-artist-name {
    cursor: help;
}

.ex-cage-artist-popup {
    padding: 8px 4px;
    background: rgba(255, 255, 255, 0.6);
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    min-width: 300px;
    box-shadow: none;
    color-scheme: light;
    box-sizing: border-box;
}

.ex-cage-artist-popup-title {
    font-weight: bold;
    margin: 0 0 6px 0;
    font-size: 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    position: relative;
    gap: 6px;
    color: #111;
}

.ex-cage-artist-popup-title-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
    flex-wrap: nowrap;
}

.ex-cage-artist-popup-favourite {
    border: none;
    background: transparent;
    padding: 0;
    margin: 0;
    cursor: pointer;
    color: #888;
    font-size: 12px;
    line-height: 1;
}

.ex-cage-artist-popup-favourite.is-favourite {
    color: #f91880;
}

.ex-cage-artist-popup-favourite:hover {
    transform: scale(1.08);
}

// .ex-cage-artist-favourite-inline {
//     color: #f91880;
//     margin-left: 4px;
//     font-size: 11px;
//     line-height: 1;
// }

.ex-cage-popup-settings-icon {
    position: absolute;
    top: -4px;
    right: -4px;
    cursor: pointer;
    color: #222 !important;
    opacity: 0.7;
    transition: opacity 0.2s;
    font-size: 14px;
    padding: 2px;
    line-height: 1;
    font-family: system-ui, -apple-system, sans-serif;
}

.ex-cage-popup-settings-icon:hover {
    opacity: 1;
}

.ex-cage-artist-popup-category {
    font-weight: normal;
    font-size: 10px;
    opacity: 0.7;
    padding-right: 22px;
        cursor: pointer;
        user-select: none;
    }

    .ex-cage-artist-popup-category:hover {
        opacity: 1;
        text-decoration: underline;
}

    .ex-cage-category-dropdown {
        padding-right: 22px;
    }

.ex-cage-artist-popup ul {
    list-style: none;
    padding: 0;
    margin: 0 0 8px 0;
}

.ex-cage-artist-popup li {
    margin: 4px 0;
    line-height: 1.4;
    display: flex;
    align-items: center;
    gap: 6px;
}

.ex-cage-account-label {
    text-decoration: none;
    font-size: 11px;
    color: inherit;
}

.ex-cage-rip-toggle {
    border: none;
    background: transparent;
    padding: 0 2px;
    margin: 0;
    cursor: pointer;
    font-size: 12px;
    line-height: 1;
    color: inherit;
    font-family: system-ui, -apple-system, sans-serif;
}
.ex-cage-rip-toggle:disabled {
    cursor: default;
    opacity: 0.6;
}
.ex-cage-rip-now {
    border: none;
    background: transparent;
    padding: 0 2px;
    margin: 0;
    cursor: pointer;
    font-size: 11px;
    line-height: 1;
    color: inherit;
    font-family: system-ui, -apple-system, sans-serif;
    margin-left: 6px;
}
.ex-cage-rip-now:disabled {
    cursor: default;
    opacity: 0.6;
}
.ex-cage-artist-popup a:hover {
    text-decoration: underline;
}

.ex-cage-popup-buttons {
    display: flex;
    gap: 4px;
    padding-top: 6px;
}

.ex-cage-popup-button {
    flex: 1;
    padding: 4px 6px;
    border: 1px solid rgba(0, 0, 0, 0.2);
    background: rgba(255, 255, 255, 0.95);
    color: #111 !important;
    border-radius: 4px;
    cursor: pointer;
    font-size: 10px;
    text-align: center;
    transition: background 0.2s;
}

.ex-cage-popup-button-fixed {
    flex: 0 0 24px;
    width: 24px;
    height: 24px;
    padding: 6px;
    font-size: 9px;
    white-space: normal;
    line-height: 1.1;
    font-family: system-ui, -apple-system, sans-serif;
}

.ex-cage-popup-button:hover {
    background: rgba(255, 255, 255, 0.8);
}

.ex-cage-popup-button:active {
    background: rgba(200, 200, 200, 0.5);
}

.ex-cage-unsorted-account {
    display: inline-block;
}

.ex-cage-account-asterisk {
    padding: 0 2px;
    display: inline-block;
    cursor: help;
}

button.ex-cage-account-asterisk.ex-cage-unsorted-plus {
    appearance: none;
    border: 0;
    margin: 0;
    line-height: inherit;
    vertical-align: baseline;
    cursor: pointer;
}

button.ex-cage-account-asterisk.ex-cage-unsorted-plus:disabled {
    cursor: progress;
    opacity: 1;
}

.ex-cage-no-match {
    display: inline-block;
}

.ex-cage-no-match-button {
    display: inline-block;
    width: 18px;
    height: 18px;
    line-height: 18px;
    border-radius: 50%;
    text-align: center;
    cursor: help;
    font-weight: bold;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font-size: 14px;
    transition: opacity 0.2s;
}

    .ex-cage-notice {
        position:fixed; z-index:2147483647; box-sizing:border-box; max-width:min(300px, calc(100vw - 16px));
        padding:6px 9px; background:#24242b; color:#fff; border:1px solid #777; border-radius:8px;
        box-shadow:0 3px 12px #0005; font:12px/1.35 system-ui,sans-serif; text-align:start;
        overflow-wrap:anywhere; pointer-events:none; opacity:1; transition:opacity .2s ease;
    }
    .ex-cage-notice[data-kind="error"] { border-color:#dc8c86; }
    .ex-cage-notice.is-fading { opacity:0; }
    @media (prefers-reduced-motion:reduce) { .ex-cage-notice { transition:none; } }
.ex-cage-no-match-button:hover {
    opacity: 0.8;
}

.ex-cage-no-match-button:active {
    opacity: 0.6;
}

.ex-cage-ui-tip {
    border: none;
    border-radius: 8px;
    box-shadow: none;
    background: transparent;
    padding: 0;
    margin: 0;
}

.ex-cage-artist-name,
.ex-cage-account-asterisk {
    font: inherit;
    font-size: inherit;
    font-weight: normal;
    background: rgba(255, 255, 255, 1);
    border-radius: 8px;
    padding: 0 3px;
    box-shadow: 0 0 0 1px rgb(0, 0, 0);
}

.ex-cage-artist-name::before,
.ex-cage-account-asterisk::before {
    content: "";
    display: inline-block;
    width: 0.85em;
    height: 0.85em;
    margin-right: 0.25em;
    vertical-align: -0.1em;
    background-image: url("data:image/png;base64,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");
    background-size: contain;
    background-repeat: no-repeat;
}

.ex-cage-status-ripping { color: green; }
.ex-cage-status-ripped { color: blue; }
.ex-cage-status-failed { color: #e35749; }
.ex-cage-status-purple { color: #4a0054; }
.ex-cage-status-purple-muted { color: #9465aa; }
.ex-cage-status-grey { color: grey; }
.ex-cage-status-black { color: black; }
.ex-cage-status-red { color: red; }

.ex-cage-artist-ripping { color: green; }
.ex-cage-artist-ripped { color: blue; }
.ex-cage-artist-failed { color: #e35749; }
.ex-cage-artist-purple { color: #4a0054; }
.ex-cage-artist-purple-muted { color: #9465aa; }
.ex-cage-artist-grey { color: grey; }
.ex-cage-artist-black { color: black; }

@media (prefers-color-scheme: dark) {
    .ex-cage-artist-name,
    .ex-cage-account-asterisk {
        background: rgba(255, 255, 255, 0.35);
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.6);
    }

    button.ex-cage-account-asterisk.ex-cage-unsorted-plus {
        background: #fff;
        color: #222;
    }

    .ex-cage-status-ripping { color: #52c41a; }
    .ex-cage-status-ripped { color: #4d9eff; }
    .ex-cage-status-failed { color: #ff9f66; }
    .ex-cage-status-purple { color: #c797ff; }
    .ex-cage-status-purple-muted { color: #b08bd6; }
    .ex-cage-status-grey { color: #888; }
    .ex-cage-status-black { color: #ddd; }
    .ex-cage-status-red { color: #ff7a73; }

    .ex-cage-artist-ripping { color: #52c41a; }
    .ex-cage-artist-ripped { color: #4d9eff; }
    .ex-cage-artist-failed { color: #ff9f66; }
    .ex-cage-artist-purple { color: #c797ff; }
    .ex-cage-artist-purple-muted { color: #b08bd6; }
    .ex-cage-artist-grey { color: #888; }
    .ex-cage-artist-black { color: #ddd; }
}

.ex-cage-artist-tag {
    white-space: nowrap;
}
.ex-cage-artist-tag.inline {
    display: inline-block;
    margin-left: 0.5em;
}
.ex-cage-artist-tag a:not(#id) {
    color: var(--cage-helper-theme-cat-4) !important;
    margin-left: 0.3ch;
    text-decoration: none;
}
.ex-cage-artist-tag::before {
    content: "C";
    display: inline-block;
    font-weight: bold;
    font-size: 0.8em;
    line-height: 0.8em;
    color: var(--cage-helper-theme-cat-4);
    border: 1px solid currentColor;
    border-radius: 2px;
    padding: 0 0.25em;
    vertical-align: middle;
}

#ex-cage-ui-settings, #ex-cage-ui-message {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 3000001;
}
`;

const TOOLTIP_CSS = /* CSS */`
.loading-data, .loading-data a {
    cursor: wait;
}
#ex-cage-ui-tips {
    pointer-events: none;
}
#ex-cage-ui-tips > * {
    pointer-events: all;
    z-index: 3000000;
}

.ex-cage-ui-tip {
    position: absolute;
    --bc: #E2E2E2;
    background: var(--bg, white);
    padding: 5px 9px;
    max-width: 622px;
    font-size: 10.5px;
    line-height: 12px;
    box-sizing: initial;
    border: 1px solid var(--bc);
    text-align: left;
    color: #454545;
}
.ex-cage-ui-tip.tip-dark {
    --bc: #303030;
    color: #f3f3f3;
}
.ex-cage-ui-tip .arrow {
    position: absolute;
    bottom: -8px;
    border-left: 3px solid transparent;
    border-right: 3px solid transparent;
    border-top: 8px solid var(--bg);
    filter: drop-shadow(1px 1px var(--bc)) drop-shadow(-1px 1px var(--bc));
}
.ex-cage-ui-tip[data-placement=bottom] .arrow {
    bottom: auto;
    top: -8px;
    border-top: none;
    border-bottom: 8px solid var(--bg);
    filter: drop-shadow(1px -1px var(--bc)) drop-shadow(-1px -1px var(--bc));
}
`;

/** @typedef {{tooltip: HTMLElement, content: HTMLElement, target: HTMLElement}} TooltipInstance */
/**
 * @callback TooltipConstructor
 * @param {HTMLElement} target Element triggering the tooltip
 * @param {(tip: TooltipInstance) => void} contentProvider Tooltip content setter
 * @returns {void}
 */

/** @type {TooltipConstructor} */
const addTooltip = (target, contentProvider, { preferAbove = false } = {}) => {
    let timer, tooltip, controller;
    const cancel = () => clearTimeout(timer);
    const hide = () => {
        cancel();
        controller?.abort();
        tooltip?.remove();
        tooltip = undefined;
    };
    const scheduleHide = () => { cancel(); timer = setTimeout(hide, 250); };
    const show = () => {
        if (tooltip || !target.isConnected) return;
        const element = document.createElement("div");
        tooltip = element;
        element.className = "ex-cage-ui-tip";
        element.style.cssText = "position:fixed;z-index:3000000;max-width:calc(100vw - 12px);";
        const content = document.createElement("div");
        element.append(content);
        document.body.append(element);
        controller = new AbortController();
        const opts = {signal: controller.signal};
        const place = () => {
            if (!target.isConnected) { hide(); return; }
            const rect = target.getBoundingClientRect();
            if (rect.bottom < 0 || rect.top > innerHeight) { hide(); return; }
            const box = element.getBoundingClientRect();
            const roomAbove = rect.top - 8;
            const roomBelow = innerHeight - rect.bottom - 8;
            const above = preferAbove
                ? box.height <= roomAbove || (box.height > roomBelow && roomAbove > roomBelow)
                : rect.bottom + box.height + 4 > innerHeight && rect.top > innerHeight - rect.bottom;
            element.style.left = `${Math.max(6, Math.min(rect.left, innerWidth - box.width - 6))}px`;
            element.style.top = `${Math.max(4, above ? rect.top - box.height - 4 : rect.bottom + 4)}px`;
        };
        element.addEventListener("pointerenter", cancel, opts);
        element.addEventListener("pointerleave", scheduleHide, opts);
        element.addEventListener("focusin", cancel, opts);
        element.addEventListener("focusout", e => { if (!element.contains(e.relatedTarget)) scheduleHide(); }, opts);
        window.addEventListener("scroll", place, { ...opts, capture: true });
        window.addEventListener("resize", place, opts);
        window.addEventListener("keydown", e => { if (e.key === "Escape") hide(); }, opts);
        const observer = new ResizeObserver(place);
        observer.observe(content);
        controller.signal.addEventListener("abort", () => observer.disconnect(), { once: true });
        try {
            Promise.resolve(contentProvider({tooltip: element, content, target, hide}))
                .then(() => { if (tooltip === element) place(); }).catch(error => { console.warn("[Cage Helper] Tooltip failed", error); hide(); });
            place();
        } catch (error) { console.warn("[Cage Helper] Tooltip failed", error); hide(); }
    };
    const scheduleShow = () => { cancel(); if (!tooltip) timer = setTimeout(show, 500); };
    target.addEventListener("pointerenter", scheduleShow);
    target.addEventListener("pointerleave", scheduleHide);
    target.addEventListener("focus", scheduleShow);
    target.addEventListener("blur", e => { if (!tooltip?.contains(e.relatedTarget)) scheduleHide(); });
};
const debuglog = DEBUG ? console.log.bind(console, "[Cage Helper]:") : () => {};

/** @param {object[]} args */
function memoizeKey (...args) {
    const paramHash = Object.fromEntries(args.entries());
    return $.param(paramHash);
}

/**
 * Tag function for template literals to remove newlines and leading spaces
 * @param {TemplateStringsArray} strings
 * @param {(string|number)[]} values
 */
function noIndents (strings, ...values) {
    // Remove all spaces before/after a tag and leave one in other cases
    const compactStrings = strings.map((str) => (
        str.replaceAll(
            /(>)?\n *(<)?/g,
            (s, lt, gt) => (lt && gt ? lt + gt : ((lt || gt) ?? " ")),
        )
    ));

    const res = Array.from({ length: values.length * 2 + 1 });
    // eslint-disable-next-line unicorn/no-for-loop
    for (let i = 0; i < values.length; i++) {
        res[i * 2] = compactStrings[i];
        res[i * 2 + 1] = values[i];
    }
    res[res.length - 1] = compactStrings.at(-1);

    return res.join("");
}

/** @type {(string: string, regex: RegExp) => RegExpMatchArray|null} */
const matchMemoized = _.memoize((string, regex) => string.match(regex), memoizeKey);

/**
 * For safe ways to use regexp in a single line of code
 * @param {string} string
 * @param {RegExp} regex
 * @param {number} [group=0]
 * @param {string} [defaultValue=""]
 */
function safeMatchMemoized (string, regex, group = 0, defaultValue = "") {
    const match = matchMemoized(string ?? "", regex);
    if (match) {
        return match[group];
    }
    return defaultValue;
}

/** @param {string} string */
function capitalize (string) {
    return string.charAt(0).toUpperCase() + string.slice(1).toLowerCase();
}

/**
 * @param {string} s1
 * @param {string} s2
 */
function naturalCompare (s1, s2) {
    const parts1 = s1.split(/(\d+)/);
    const parts2 = s2.split(/(\d+)/);

    for (let i = 0; i < Math.min(parts1.length, parts2.length); i++) {
        const elem1 = Number.parseInt(parts1[i], 10) || parts1[i];
        const elem2 = Number.parseInt(parts2[i], 10) || parts2[i];

        // eslint-disable-next-line no-continue
        if (elem1 === elem2) continue;

        if (typeof elem1 === "number" && typeof elem2 === "number") {
            return elem1 - elem2;
        }

        return elem1.toString().localeCompare(elem2.toString());
    }

    return parts1.length - parts2.length;
}

/* spell-checker: disable */
const SITE_ORDER = [
    "Pixiv",
    "Twitter",
    "Anifty",
    "ArtStation",
    "Baraag",
    "Bilibili",
    "BCY",
    "Booth",
    "Deviant Art",
    "Fantia",
    "Foundation",
    "Furaffinity",
    "Hentai Foundry",
    "Lofter",
    "Newgrounds",
    "Nico Seiga",
    "Nijie",
    "Pawoo",
    "Fanbox",
    "Pixiv Sketch",
    "Plurk",
    "Reddit",
    "Arca.live",
    "DC Inside",
    "Skeb",
    "Tinami",
    "Tumblr",
    "Weibo",
    "Misskey.io",
    "Misskey.art",
    "Misskey.design",
    "Xfolio",
    "Ask.fm",
    "Facebook",
    "FC2",
    "Gumroad",
    "Instagram",
    "Ko-fi",
    "Livedoor",
    "Mihuashi",
    "Mixi.jp",
    "Patreon",
    "Piapro.jp",
    "Picarto",
    "Privatter",
    "Sakura.ne.jp",
    "Stickam",
    "Twitch",
    "Youtube",
    "Amazon",
    "Circle.ms",
    "DLSite",
    "Doujinshi.org",
    "Erogamescape",
    "Mangaupdates",
    "Melonbooks",
    "Toranoana",
    "Wikipedia",
];

const SITE_RULES = [

    // Fanbox, Pixiv Sketch, Booth must be before Pixiv
    { name: "Fanbox", domain: "fanbox.cc" },
    { name: "Fanbox", domain: "pixiv.net", pathname: "/fanbox/" },
    { name: "Pixiv Sketch", hostname: "sketch.pixiv.net" },
    { name: "Booth", domain: "booth.pm" },
    { name: "Pixiv", domain: "pixiv.net" },
    { name: "Pixiv", domain: "pixiv.me" },
    { name: "Pixiv", domain: "pixiv.cc" },

    // TwitPic must be before twitter
    { name: "TwitPic", hostname: "twitpic.com" },
    { name: "Twitter", domain: "twitter.com" },
    { name: "Twitter", domain: "t.co" },

    { name: "About Me", domain: "about.me" },
    { name: "Arca.live", domain: "arca.live" },
    { name: "ArtStation", domain: "artstation.com" },
    { name: "ArtStreet", domain: "medibang.com" },
    { name: "BCY", domain: "bcy.net" },
    { name: "Blogger", tld: "blogspot.com" },
    { name: "Blogger", tld: "blogspot.ca" },
    { name: "Blogger", tld: "blogspot.de" },
    { name: "Blogger", tld: "blogspot.jp" },
    { name: "Blogger", tld: "blogspot.kr" },
    { name: "Blogger", tld: "blogspot.tw" },
    { name: "Bluesky", domain: "bsky.app" },
    { name: "Carrd", tld: "carrd.co" },
    { name: "Carrd", tld: "crd.co" },
    { name: "Ci-En", domain: "ci-en.net" },
    { name: "Deviant Art", domain: "deviantart.com" },
    { name: "Deviant Art", domain: "fav.me" },
    { name: "Deviant Art", domain: "sta.sh" },
    { name: "Discord", domain: "discordapp.com" },
    { name: "e621", domain: "e621.net" },
    { name: "Fandom", domain: "wikia.com" },
    { name: "FC2", domain: "fc2blog.net" },
    { name: "FC2", domain: "fc2blog.us" },
    { name: "Galleria", domain: "emotionflow.com" },
    { name: "Rule34.xxx", domain: "rule34.xxx" },
    { name: "Gumroad", domain: "gum.co" },
    { name: "Hentai Foundry", domain: "hentai-foundry.com" },
    { name: "Ko-fi", domain: "ko-fi.com" },
    { name: "Lofter", domain: "127.net" },
    { name: "Misskey.io", domain: "misskey.io" },
    { name: "Misskey.art", domain: "misskey.art" },
    { name: "Misskey.design", domain: "misskey.design" },
    { name: "Miyoushe", domain: "mihoyo.com" },
    { name: "Yande.re", domain: "yande.re" },
    { name: "Adobe Portfolio", domain: "myportfolio.com" },
    { name: "Naver Blog", hostname: "blog.naver.com" },
    { name: "Naver Post", hostname: "cafe.naver.com" },
    { name: "Naver Cafe", hostname: "post.naver.com" },
    { name: "Nico Seiga", domain: "nicovideo.jp" },
    { name: "Nico Seiga", domain: "nico.ms" },
    { name: "OpenSea", domain: "opensea.io" },
    { name: "Piapro.jp", domain: "piapro.jp" },
    { name: "Pornhub", domain: "pornhub.com" },
    { name: "Reddit", domain: "redd.it" },
    { name: "XHamster", domain: "xhamster.com" },
    { name: "XHamster", domain: "xhcdn.com" },
    { name: "Toyhouse", domain: "toyhou.se" },
    { name: "Weibo", domain: "sinaimg.cn" },

    { name: "7-Eleven MyShip", hostname: "myship.7-11.com.tw" },
    { name: "AllMyLinks", domain: "allmylinks.com" },
    { name: "Anime News Network", domain: "animenewsnetwork.com" },
    { name: "Amino", domain: "aminoapps.com" },
    { name: "AniList", domain: "anilist.co" },
    { name: "Apple Music", hostname: "music.apple.com" },
    { name: "Archive of Our Own", domain: "archiveofourown.org" },
    { name: "Art Fight", domain: "artfight.net" },
    { name: "Artists&Clients", domain: "artistsnclients.com" },
    { name: "Ask.fm", domain: "ask.fm" },
    { name: "Bahamut", domain: "gamer.com.tw" },
    { name: "BASE", domain: "theshop.jp" },
    { name: "Big Cartel", domain: "bigcartel.com" },
    { name: "Buy Me a Coffee", domain: "buymeacoffee.com" },
    { name: "Cash App", domain: "cash.app" },
    { name: "Circle.ms", domain: "circle.ms" },
    { name: "Clibo", domain: "cli-bo.com" },
    { name: "Colors Live", domain: "colorslive.com" },
    { name: "Comic Vine", hostname: "comicvine.gamespot.com" },
    { name: "Curious Cat", domain: "curiouscat.live" },
    { name: "Curious Cat", domain: "curiouscat.me" },
    { name: "Curious Cat", domain: "curiouscat.qa" },
    { name: "DLSite", domain: "dlsite.com" },
    { name: "DLSite", domain: "dlsite.net" },
    { name: "DLSite", domain: "dlsite.jp" },
    { name: "DC Inside", domain: "dcinside.com" },
    { name: "Direct.me", domain: "direct.me" },
    { name: "Doujinshi.org", domain: "doujinshi.org" },
    { name: "Doujinshi.org", hostname: "doujinshi.mugimugi.org" },
    { name: "E-Hentai", domain: "e-hentai.org" },
    { name: "E-Hentai", domain: "exhentai.org" },
    { name: "Eth.co", domain: "eth.co" },
    { name: "Excite Blog", domain: "exblog.jp" },
    { name: "Facebook", domain: "fbcdn.net" },
    { name: "FanFiction.Net", domain: "fanfiction.net" },
    { name: "Final Fantasy XIV", domain: "finalfantasyxiv.com" },
    { name: "GameFAQs", hostname: "gamefaqs.gamespot.com" },
    { name: "Gank", domain: "ganknow.com" },
    { name: "GitHub", domain: "github.com" },
    { name: "Gunsta", domain: "gumpla.jp" },
    { name: "Hatena Blog", domain: "hatenablog.com" },
    { name: "Hatena Blog", domain: "hatenablog.jp" },
    { name: "Hatena Blog", domain: "hateblo.jp" },
    { name: "Hatena Blog", domain: "st-hatena.com" },
    { name: "HoYoLAB", domain: "hoyolab.com" },
    { name: "html.co.jp", domain: "html.co.jp" },
    { name: "Image Comics", domain: "imagecomics.com" },
    { name: "Instabio", domain: "linkbio.co" },
    { name: "Itch.io", domain: "itch.io" },
    { name: "League of Comic Geeks", domain: "leagueofcomicgeeks.com" },
    { name: "LinkedIn", domain: "linkedin.com" },
    { name: "Linktree", domain: "linktr.ee" },
    { name: "Livedoor", hostname: "livedoor.blogimg.jp" },
    { name: "Livedoor", domain: "blog.jp" },
    { name: "Livedoor", domain: "diary.to" },
    { name: "Livedoor", domain: "doorblog.jp" },
    { name: "Livedoor", domain: "dreamlog.jp" },
    { name: "Livedoor", domain: "gger.jp" },
    { name: "Livedoor", domain: "ldblog.jp" },
    { name: "Livedoor", domain: "officialblog.jp" },
    { name: "Livedoor", domain: "publog.jp" },
    { name: "Livedoor", domain: "weblog.to" },
    { name: "Livedoor", domain: "xxxblog.jp" },
    { name: "Lit.link", domain: "lit.link" },
    { name: "Kirby's Comic Art", domain: "kirbyscomicart.com" },
    { name: "Kiru Made", domain: "kirumade.com" },
    { name: "Kemono Party", domain: "kemono.party" },
    { name: "Last.fm", domain: "last.fm" },
    { name: "Manga Library Z", domain: "mangaz.com" },
    { name: "Mangano", domain: "manga-no.com" },
    { name: "MarppleShop", domain: "marpple.shop" },
    { name: "Mastodon", domain: "mstdn.jp" },
    { name: "Milkshake", domain: "msha.ke" },
    { name: "MyAnimeList", domain: "myanimelist.net" },
    { name: "MyFigureCollection", domain: "myfigurecollection.net" },
    { name: "Mixi.jp", domain: "mixi.jp" },
    { name: "OCN", domain: "ocn.ne.jp" },
    { name: "OnlyFans", domain: "onlyfans.com" },
    { name: "Ou Xiang Xie Zhen", domain: "ouxiangxiezhen.com" },
    { name: "PayPal", domain: "paypal.com" },
    { name: "PayPal", domain: "paypal.me" },
    { name: "Pixel Joint", domain: "pixeljoint.com" },
    { name: "Planet Minecraft", domain: "planetminecraft.com" },
    { name: "Pronouns.page", domain: "pronouns.page" },
    { name: "Pronouny.xyz", domain: "pronouny.xyz" },
    { name: "Joyreactor", domain: "reactor.cc" },
    { name: "Jump Rookie!", hostname: "rookie.shonenjump.com" },
    { name: "RedGIFs", domain: "redgifs.com" },
    { name: "Sakura.ne.jp", domain: "sakura.ne.jp" },
    { name: "Sankaku Complex", domain: "sankakucomplex.com" },
    { name: "Scratch", hostname: "scratch.mit.edu" },
    { name: "Secret Drawing Box", hostname: "drawme.share-on.me" },
    { name: "Sheezy.art", domain: "sheezy.art" },
    { name: "Solo.to", domain: "solo.to" },
    { name: "SoundCloud", domain: "soundcloud.com" },
    { name: "Square", domain: "squareup.com" },
    { name: "Steam", domain: "steamcommunity.com" },
    { name: "SubscribeStar", domain: "subscribestar.adult" },
    { name: "SubscribeStar", domain: "subscribestar.com" },
    { name: "SuperRare", domain: "superrare.com" },
    { name: "Taiwan Doujinshi Center", domain: "doujin.com.tw" },
    { name: "TeePublic", domain: "teepublic.com" },
    { name: "Telegram", domain: "t.me" },
    { name: "TensorArt", domain: "tensor.art" },
    { name: "The Interviews", domain: "theinterviews.jp" },
    { name: "Toyhouse", domain: "toyhou.se" },
    { name: "tsunagu.cloud", domain: "tsunagu.cloud" },
    { name: "Vimeo", domain: "livestream.com" },
    { name: "Weebly", domain: "weeblysite.com" },
    { name: "Willow", domain: "wlo.link" },
    { name: "Wix", domain: "wixsite.com" },
    { name: "WordPress", domain: "wordpress.com" },
    { name: "Youtube", domain: "youtu.be" },

    // Known sites without specific rules

    { name: "4chan" },
    { name: "Afdian" },
    { name: "Aibooru" },
    { name: "Amazon" },
    { name: "Ameblo" },
    { name: "Anifty" },
    { name: "Animexx" },
    { name: "Artfol" },
    { name: "Artistree" },
    { name: "Aryion" },
    { name: "Atwiki" },
    { name: "Baidu" },
    { name: "Bandcamp" },
    { name: "Baraag" },
    { name: "Beacons" },
    { name: "Behance" },
    { name: "Biglobe" },
    { name: "Bilibili" },
    { name: "Booklive" },
    { name: "Boosty" },
    { name: "Cafe24" },
    { name: "Carbonmade" },
    { name: "Catbox" },
    { name: "Charasuji" },
    { name: "Chongya" },
    { name: "Civitai" },
    { name: "Class101" },
    { name: "Clip-studio" },
    { name: "Coconala" },
    { name: "Cohost" },
    { name: "Commishes" },
    { name: "Creatorlink" },
    { name: "Crepu" },
    { name: "Cubebrush" },
    { name: "Dc" },
    { name: "Dmm" },
    { name: "Dotpict" },
    { name: "Douyin" },
    { name: "Drawcrowd" },
    { name: "Drum" },
    { name: "Enty" },
    { name: "Erogamescape" },
    { name: "Etsy" },
    { name: "Famiport" },
    { name: "Fansly" },
    { name: "Fantia" },
    { name: "Fiverr" },
    { name: "Flavors" },
    { name: "Flickr" },
    { name: "Foriio" },
    { name: "Foundation" },
    { name: "Furaffinity" },
    { name: "Fusetter" },
    { name: "Gelbooru" },
    { name: "Geocities" },
    { name: "Giftee" },
    { name: "Goo" },
    { name: "Google" },
    { name: "Grafolio" },
    { name: "Hatena" },
    { name: "Hitomi" },
    { name: "Huaban" },
    { name: "Imagis" },
    { name: "Imgur" },
    { name: "Infoseek" },
    { name: "Inkbunny" },
    { name: "Inprnt" },
    { name: "Instagram" },
    { name: "Itaku" },
    { name: "Iwara" },
    { name: "Jimdo" },
    { name: "Kakao" },
    { name: "Kickstarter" },
    { name: "Konachan" },
    { name: "Letterboxd" },
    { name: "Line" },
    { name: "Listography" },
    { name: "Luscious" },
    { name: "Lynkfire" },
    { name: "M-pe" },
    { name: "Makersplace" },
    { name: "Manba" },
    { name: "Mangaupdates" },
    { name: "Marshmallow-qa" },
    { name: "Marvel" },
    { name: "Mblg" },
    { name: "Mega" },
    { name: "Melonbooks" },
    { name: "Mihoyo" },
    { name: "Mihuashi" },
    { name: "Mobygames" },
    { name: "Monappy" },
    { name: "Mottohomete" },
    { name: "Neocities" },
    { name: "Newgrounds" },
    { name: "Nijie" },
    { name: "Nizima" },
    { name: "Note" },
    { name: "Notion" },
    { name: "Objkt" },
    { name: "Odaibako" },
    { name: "Ofuse" },
    { name: "Onaco" },
    { name: "Overdoll" },
    { name: "Partme" },
    { name: "Patreon" },
    { name: "Pawoo" },
    { name: "Peing" },
    { name: "Photozou" },
    { name: "Picarto" },
    { name: "Picdig" },
    { name: "Picrew" },
    { name: "Piczel" },
    { name: "Pillowfort" },
    { name: "Pinterest" },
    { name: "Pixellent" },
    { name: "Pixiv-comic" },
    { name: "Plurk" },
    { name: "Poipiku" },
    { name: "Pornhub" },
    { name: "Portfoliobox" },
    { name: "Postype" },
    { name: "Potofu" },
    { name: "Privatter" },
    { name: "Profcard" },
    { name: "Recomet" },
    { name: "Redbubble" },
    { name: "Rentry" },
    { name: "Retrospring" },
    { name: "Roblox" },
    { name: "Rule34.us" },
    { name: "Safebooru" },
    { name: "Shopee" },
    { name: "Skeb" },
    { name: "Sketchfab" },
    { name: "Sketchmob" },
    { name: "Skima" },
    { name: "Society6" },
    { name: "Spinspin" },
    { name: "Spotify" },
    { name: "Stickam" },
    { name: "Storenvy" },
    { name: "Streamlabs" },
    { name: "Suzuri" },
    { name: "Taittsuu" },
    { name: "Taobao" },
    { name: "Tapas" },
    { name: "Taplink" },
    { name: "Tbib" },
    { name: "Tellonym" },
    { name: "Threadless" },
    { name: "Threads" },
    { name: "Throne" },
    { name: "Tictail" },
    { name: "Tiktok" },
    { name: "Tinami" },
    { name: "Tistory" },
    { name: "Togetter" },
    { name: "Toranoana" },
    { name: "Trakteer" },
    { name: "Trello" },
    { name: "Tumblr" },
    { name: "Twipple" },
    { name: "Twitcasting" },
    { name: "Twitch" },
    { name: "Twpf" },
    { name: "Ustream" },
    { name: "Venmo" },
    { name: "Vgen" },
    { name: "Vk" },
    { name: "Wavebox" },
    { name: "Weasyl" },
    { name: "Webmshare" },
    { name: "Webtoons" },
    { name: "Wikipedia" },
    { name: "Xfolio" },
    { name: "Xiaohongshu" },
    { name: "Yahoo" },
    { name: "Yfrog" },
    { name: "Zerochan" },
];
/* spell-checker: enable */

/** @param {string} siteName */
function getSitePriority (siteName) {
    const priority = SITE_ORDER.indexOf(siteName);
    return priority < 0 ? 1000 : priority;
}

/** @param {string} siteUrl */
function getSiteName (siteUrl) {
    const { hostname, pathname } = new URL(siteUrl);
    const { domain, sld, tld } = /** @type {import("psl").ParsedDomain} */ (psl.parse(hostname));

    const match = SITE_RULES.find(
        (rule) => (rule.hostname || rule.domain || rule.tld || rule.pathname)
            && (!rule.hostname || rule.hostname === hostname)
            && (!rule.domain || rule.domain === domain)
            && (!rule.tld || rule.tld === tld)
            && (!rule.pathname || pathname.includes(rule.pathname)),
    );

    return match ? match.name : capitalize(sld || tld || hostname);
}

/** @param {string} siteUrl */
function getSiteDisplayDomain (siteUrl) {
    const { hostname } = new URL(siteUrl);
    const { domain, tld } = /** @type {import("psl").ParsedDomain} */ (psl.parse(hostname));
    return domain || tld || hostname;
}

/**
 * Checks whether the url is normalized and optionally normalizes
 * @typedef {object} UrlNormalizer
 * @prop {false} [valid] Mark all domain's urls as requiring normalization
 * @prop {RegExp} [path] Test for normalized url path
 * @prop {RegExp} [params] Test for normalized url search params
 * @prop {(url:URL) => string} [normalize] Url normalizer
 */

/**
 * Normalizes URLs for profile matching
 * @param {string} targetUrl
 * @param {Record<string, UrlNormalizer>} normalizers
 * @param {number} [depth]
 * @returns {{ url:string, error:string }}
 */
function normalizeURL (targetUrl, normalizers, depth = 0) {
    if (depth > 10) {
        return {
            url: targetUrl,
            error: `Recursive URL normalization: ${targetUrl}`,
        };
    }
    const url = new URL(targetUrl);
    if (url.protocol !== "https:") url.protocol = "https:";
    let host = url.hostname;
    if (!(host in normalizers)) {
        host = ".".concat(host.split(".").slice(-2).join("."));
    }
    if (!(host in normalizers)) {
        return {
            url: targetUrl,
            error: `Unsupported domain: ${host}`,
        };
    }

    const {
        valid, path, params, normalize,
    } = normalizers[host];
    if (valid === false || path && !path.test(url.pathname) || params && !params.test(url.search)) {
        if (!normalize) {
            return {
                url: targetUrl,
                error: `Normalization isn't implemented: ${targetUrl}`,
            };
        }
        // Normalize and validate the url without infinite loop
        const normalizedUrl = normalize(url);
        if (normalizedUrl === targetUrl) {
            return {
                url: normalizedUrl,
                error: `URL normalized to itself: ${targetUrl}`.trim(),
            };
        }
        return normalizeURL(normalizedUrl, normalizers, depth + 1);
    }
    let normalizedUrl = url.toString();
    if (normalizedUrl.endsWith("/")) normalizedUrl = normalizedUrl.slice(0, -1);
    return {
        url: normalizedUrl,
        error: "",
    };
}

/** @type {Record<string, UrlNormalizer>} */
const NORMALIZE_PROFILE_URL = {
    ".artstation.com": {
        path: /^\/[\w-]+$/,
        normalize (url) {
            const username = safeMatchMemoized(url.hostname, /([\w-]+)\.artstation\.com/, 1);
            return `https://www.artstation.com/${username}`;
        },
    },
    "baraag.net": {
        path: /^\/@[\w-]+$/,
    },
    "bcy.net": {
        path: /^\/u\/\d+$/,
    },
    "bsky.app": {},
    "ci-en.net": {
        path: /^\/creator\/\d+$/,
    },
    ".deviantart.com": {
        path: /^\/[\w-]+$/,
        normalize (url) {
            const username = safeMatchMemoized(url.hostname, /([\w-]+)\.deviantart\.com/, 1);
            return `https://www.deviantart.com/${username}`;
        },
    },
    ".fanbox.cc": { path: /^\/$/ },
    "fantia.jp": {
        path: /^\/(\w+|fanclubs\/\d+)$/,
    },
    "www.hentai-foundry.com": {
        path: /^\/user\/[\w-]+$/,
        normalize (url) {
            const username = safeMatchMemoized(url.pathname, /\/user\/([\w-]+)(\/profile)?/, 1);
            return `https://www.hentai-foundry.com/user/${username}`;
        },
    },
    "medibang.com": {},
    "misskey.art": {
        path: /^\/@\w+$/,
    },
    "misskey.design": {
        path: /^\/@\w+$/,
    },
    "misskey.io": {
        path: /^\/@\w+$/,
    },
    "seiga.nicovideo.jp": {
        path: /^\/user\/illust\/\d+$/,
    },
    "www.nicovideo.jp": {
        path: /^\/user\/\d+$/,
    },
    "nijie.info": {
        path: /^\/members\.php$/,
        params: /id=\d+/,
    },
    "pawoo.net": {
        path: /^\/@[\w-]+$/,
    },
    "www.reddit.com": {
        path: /^\/(?:user|u)\/[\w-]+\/?$/,
        normalize (url) {
            const username = safeMatchMemoized(url.pathname, /^\/(?:user|u)\/([\w-]+)/, 1);
            return `https://www.reddit.com/user/${username}`;
        },
    },
    ".reddit.com": {
        valid: false,
        normalize (url) {
            const username = safeMatchMemoized(url.pathname, /^\/(?:user|u)\/([\w-]+)/, 1);
            return username
                ? `https://www.reddit.com/user/${username}`
                : `https://www.reddit.com${url.pathname}`;
        },
    },
    "www.pixiv.net": {
        path: /^\/users\/\d+$/,
        normalize (url) {
            const userId = url.pathname === "/member.php"
                ? safeMatchMemoized(url.search, /id=(\d+)/, 1)
                : safeMatchMemoized(url.pathname, /(?:\/en)?\/users\/(\d+)/, 1);
            return `https://www.pixiv.net/users/${userId}`;
        },
    },
    "skeb.jp": {
        path: /^\/@\w+$/,
    },
    "www.tinami.com": {
        path: /^\/creator\/profile\/\d+$/,
    },
    "twitter.com": {
        path: /^\/[\w-]+|\/intent\/user$/,
    },
    "mobile.twitter.com": {
        valid: false,
        normalize (url) {
            return `https://twitter.com${url.pathname}`;
        },
    },
    "www.weibo.com": {
        path: /^\/([pu]\/\d+)|(n\/)/,
    },
    ".weibo.com": {
        valid: false,
        normalize (url) {
            return `https://www.weibo.com${url.pathname}`;
        },
    },
    "x.com": {
        valid: false,
        normalize (url) {
            return `https://twitter.com${url.pathname}`;
        },
    },
    "www.xiaohongshu.com": {
        valid: false,
        normalize (url) {
            return `https://www.xiaohongshu.com${url.pathname}`;
        },
    },
};

/**
 * Normalizes URLs for profile matching
 * @param {string} profileUrl
 * @returns {string}
 */
function normalizeProfileURL (profileUrl) {
    const { url, error } = normalizeURL(profileUrl.toLowerCase(), NORMALIZE_PROFILE_URL);
    if (error) {
        console.error("[Cage Helper]:", error);
    }
    return url;
}

/** @typedef {string|RegExp|[string[]]|[string|string[]|RegExp, string]} RCCond */
/** @template {RCCond} C @typedef {C extends Readonly<[any, string]> ? C[1] : never} RCKey */
// eslint-disable-next-line max-len
/** @template {RCCond} C @typedef {C extends Readonly<[any, string]> ? C[0] extends `*` ? string[] : C[0] extends RegExp ? RegExpMatchArray : string : never} RCProp */
// eslint-disable-next-line max-len
/** @template {RCCond[]} C @typedef {Readonly<{[K in C[number] as RCKey<K>]: RCProp<K>}>} RCMatch */
// eslint-disable-next-line max-len
/** @template C @template M @template R @typedef {[C] | [C, (m:M)=>R] | [C, (m:M)=>boolean, (m:M)=>R]} RCCaseParams */
// eslint-disable-next-line max-len
/** @typedef {<const C extends RCCond[], R extends Record<string, any> = RCMatch<C>> (...args: RCCaseParams<C, RCMatch<C>, R>) => (array:string[])=>R|null} RCCaseFn */
// For some reason contextually typed function fails to infer the R type, so cannot type the fn directly. Probably https://github.com/microsoft/TypeScript/issues/58580
/**
 * A single case for rubyArraySwitch.
 * The first param - pattern of the string array: `Array<pattern|[pattern, name]>` where
 * `pattern` is `"_"` (anything), `"**"` (any number of any items), string or
 * string array (exact match) or RegExp, and `name` is name for the saving the match.
 * The second optional param - extra check for the matching.
 * The last optional param - converter of matched data.
 * @type {RCCaseFn}
 */
// eslint-disable-next-line sonarjs/cognitive-complexity
function rubyArrayCase (checks, fn1, fn2) {
    const afterCheck = fn2 ? fn1 : null;
    const convert = fn2 ?? fn1;
    return (array) => {
        /** @type {any} */
        const matches = {};
        let i = 0;
        // eslint-disable-next-line no-labels, no-restricted-syntax
        mainLoop: for (let j = 0; j < checks.length; j++) {
            const check = checks[j];
            const [pattern, prop] = Array.isArray(check) ? check : [check];
            if (i >= array.length && check !== "**") {
                return null;
            }
            if (pattern instanceof RegExp) {
                const match = pattern.exec(array[i]);
                if (!match) return null;
                if (prop) matches[prop] = match;
            } else if (Array.isArray(pattern)) {
                if (pattern.includes(array[i])) {
                    if (prop) matches[prop] = array[i];
                } else {
                    return null;
                }
            } else {
                switch (pattern) {
                    case "**": {
                        const restChecks = checks.slice(j + 1);
                        for (let ii = array.length; ii > i; ii--) {
                            const res = rubyArrayCase(restChecks)(array.slice(ii));
                            if (res) {
                                if (prop) matches[prop] = array.slice(ii);
                                Object.assign(matches, res);
                                i = array.length - 1;
                                // eslint-disable-next-line no-labels
                                break mainLoop;
                            }
                        }
                        if (prop) matches[prop] = [];
                        break;
                    }
                    case "_":
                        if (prop) matches[prop] = array[i];
                        break;
                    case array[i]:
                        if (prop) matches[prop] = array[i];
                        break;
                    default:
                        return null;
                }
            }
            i += 1;
        }
        if (i < array.length - 1) return null;
        if (afterCheck && !afterCheck(matches)) return null;
        return convert ? convert(matches) : matches;
    };
}

// https://stackoverflow.com/questions/65750673/collapsing-a-discriminated-union-derive-an-umbrella-type-with-all-possible-key
// eslint-disable-next-line max-len
/** @template U @typedef {(U extends any ? (k: U) => void : never) extends ((k: infer I) => void) ? I : never} UnionToIntersection */
/** @template T @typedef {T & { [str: string]: undefined; }} Indexable */
/** @template T @typedef {{ [K in keyof T]: undefined }} UndefinedValues */
/** @template T @typedef {keyof UnionToIntersection<UndefinedValues<T>>} AllUnionKeys */
/** @template T @typedef {{ [K in AllUnionKeys<T> & string]: Indexable<T>[K] }} CollapseUnion */

/**
 * Ruby-like implementation of case-in for arrays
 * @template {Array<(arr: string[]) => any>} C
 * @param {string[]} array - the strings to match
 * @param {C} cases - rubyArrayCase's
 * @returns {Partial<CollapseUnion<Exclude<ReturnType<C[number]>, null>>>}
 */
function rubyArraySwitch (array, ...cases) {
    for (const rubyCase of cases) {
        const res = rubyCase(array);
        if (res !== null) return res;
    }
    // @ts-ignore
    return {};
}

/**
 * Split url into parts
 * @param {URL} url
 */
function splitUrl (url) {
    const pathSegments = url.pathname.split("/").filter(Boolean);
    const {
        subdomain, domain,
    } = /** @type {import("psl").ParsedDomain} */(psl.parse(url.hostname));
    return {
        subdomain: subdomain ?? "",
        domain: domain ?? "",
        pathSegments,
    };
}

/**
 * @satisfies {Record<string, UrlNormalizer["normalize"]>}
 */
const SOURCE_NORMALIZER = {
    deviantArt (url) {
        const { subdomain, domain, pathSegments } = splitUrl(url);
        const { id, filename } = rubyArraySwitch(
            [domain, ...pathSegments],
            rubyArrayCase(["deviantart.net", "**", ["_", "filename"]]),
            rubyArrayCase(["deviantart.com", "download", ["_", "id"], "**"]),
            rubyArrayCase(["deviantart.com", [["deviation", "view"]], ["_", "id"]]),
            rubyArrayCase(
                ["deviantart.com", ["_", "user"], "art", [/^(?:([\w-]+)-)?(\d+)$/i, "reg"]],
                (m) => ({ ...m, id: m.reg[2] }),
            ),
            rubyArrayCase(
                ["deviantart.com", "art", [/^([\w-]+)-(\d+)$/i, "reg"]],
                () => subdomain !== "www",
                (m) => ({ ...m, id: m.reg[2] }),
            ),
            rubyArrayCase(
                ["deviantart.com", [["view.php", "view-full.php"]]],
                () => !!url.searchParams.get("id")?.match(/^\d+$/),
                () => ({ id: url.searchParams.get("id") }),
            ),
        );

        let workId = id ?? 0;
        if (filename) {
            const name = filename.replace(/\.\w+$/, "");
            const regexps = [
                /^.+_by_.+[_-]d([\da-z]+)(?:-\w+)?$/i,
                /^[\da-f]{32}-d([\da-z]+)$/,
                /^d([\da-z]{6})-h{8}(?:-h{4}){3}-h{12}/,
            ];
            for (const reg of regexps) {
                const match = reg.exec(name);
                if (match) {
                    workId = Number.parseInt(match[1], 36);
                    break;
                }
            }
        }

        if (workId) return `https://www.deviantart.com/deviation/${workId}`;
        return url.toString();
    },
    fandom (url) {
        /** @type {Record<string, string|undefined>} */
        const WIKI_NAMES = {
            // "lang/database_name": subdomain
            /* spell-checker: disable */
            "/adventuretimewithfinnandjake": "adventuretime",
            "/age-of-ishtaria": "ishtaria",
            "/atelierseries": "atelier",
            "/b-dapedia": "bdaman",
            "/blackbullet2": "blackbullet",
            "/blacksurvival_gamepedia_en": "blacksurvival",
            "/capcomdatabase": "capcom",
            "/dragalialost_gamepedia_en": "dragalialost",
            "/dragonauttheresonance": "dragonaut",
            "/dungeon-ni-deai-o-motomeru": "danmachi",
            "/dynastywarriors": "koei",
            "/fault-milestone8968": "fault-series",
            "/genjitsushugisha": "genkoku",
            "/gen-impact": "genshin-impact",
            "/gensin-impact": "genshin-impact",
            "/grimm-notes-jp": "grimms-notes-jp",
            "/guilty-gear": "guiltygear",
            "/harvestmoonrunefactory": "therunefactory",
            "/honkaiimpact3_gamepedia_en": "honkaiimpact3",
            "/isekai-maou-to-shoukan-shoujo-dorei-majutstu": "isekai-maou",
            "/kagura": "senrankagura",
            "/langrisser_gamepedia_en": "langrisser",
            "/littlewitch": "little-witch-academia",
            "/madannooutovanadis": "madan",
            "/magiarecord-en": "magireco",
            "/magic-school-lussid": "sid-story",
            "/mahousenseinegima": "negima",
            "/masterofeternity_gamepedia_en": "masterofeternity",
            "/ninehourspersonsdoors": "zeroescape",
            "/onigiri-en": "onigiri",
            "/p__": "hero",
            "/ritualofthenight": "bloodstained",
            "/rockman_x_dive": "rockman-x-dive",
            "/romancingsaga": "saga",
            "/shirocolle": "shiropro",
            "/silent": "silenthill",
            "/strikewitches": "worldwitches",
            "/sword-art-online": "swordartonline",
            "ru/sword-art-online": "sword-art-online",
            "es/sao": "swordartonline",
            "/senkizesshousymphogear": "symphogear",
            "/talesofseries-the-tales-of": "tales-of",
            "/tensei-shitara-slime-datta-ke": "tensura",
            "/the-dreath-mage-who-doesnt-want-a-fourth-time": "death-mage",
            "/to-aru-majutsu-no-index": "toarumajutsunoindex",
            "/utawareru": "utawarerumono",
            "/yorukuni": "nightsofazure",
            "/youkoso-jitsuryoku-shijou-shugi-no-kyoushitsu-e": "you-zitsu",
            "/zoe": "zoneoftheenders",
            /* spell-checker: enable */
        };

        const { pathSegments } = splitUrl(url);

        if (pathSegments[0]?.match(/^__cb\d+$/)) pathSegments.shift();
        const { wikiName, prefix, file } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(
                // unresolvable case
                [[/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/, "imageUuid"], "**"],
            ),
            rubyArrayCase(
                [["_", "wikiName"], "images", /^[\da-f]$/, /^[\da-f]{2}$/, ["_", "file"], "**"],
                (match) => ({
                    ...match,
                    prefix: url.searchParams.get("path-prefix"),
                }),
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                [["_", "wikiName"], ["_", "prefix"], "images", /^[\da-f]$/, /^[\da-f]{2}$/, ["_", "file"], "**"],
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                [["_", "wikiName"], "images", "thumb", /^[\da-f]$/, /^[\da-f]{2}$/, ["_", "file"], "**"],
                (match) => ({
                    ...match,
                    prefix: url.searchParams.get("path-prefix"),
                }),
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                [["_", "wikiName"], ["_", "prefix"], "images", "thumb", /^[\da-f]$/, /^[\da-f]{2}$/, ["_", "file"], "**"],
            ),
        );

        const lang = prefix === "en" || !prefix?.match(/^\w{2,3}(-\w{2,3})?$/) ? "" : prefix;
        const subdomain = WIKI_NAMES[`${lang}/${wikiName}`] ?? wikiName;
        const site = wikiName ? (lang ? `https://${subdomain}.fandom.com/${lang}` : `https://${subdomain}.fandom.com`) : null;
        if (site && file) return `${site}/wiki/File:${file}`;
        return url.toString();
    },
    fantia (url) {
        const { pathSegments } = splitUrl(url);
        const { postId, productId } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["uploads", ["_", "type"], [["file", "image"]], ["_", "id"], [/(\w+_)?([\w-]+\.\w+)/, "ref"]],
                (m) => {
                    switch (m.type) {
                        case "post": return { postId: m.id };
                        case "product": return { productId: m.id };
                        default: return {};
                    }
                },
            ),
            rubyArrayCase(
                ["posts", ["_", "postId"], "album_image"],
                () => url.searchParams.has("query"),
                (m) => m,
            ),
            rubyArrayCase(
                ["posts", [/\d+/, "id"], "**"],
                (m) => ({ postId: m.id[0] }),
            ),
            rubyArrayCase(
                ["products", [/\d+/, "id"], "**"],
                (m) => ({ productId: m.id[0] }),
            ),
        );

        if (postId) return `https://fantia.jp/posts/${postId}`;
        if (productId) return `https://fantia.jp/products/${productId}`;
        return url.toString();
    },
    hentaiFoundry (url) {
        const { subdomain, pathSegments } = splitUrl(url);

        const { workId, username } = rubyArraySwitch(
            [subdomain, ...pathSegments],
            rubyArrayCase(
                ["pictures", "_", ["_", "username"], [/^\d+$/, "workId"], ["_", "filename"]],
                (m) => ({ ...m, workId: m.workId[0] }),
            ),
            rubyArrayCase(
                ["pictures", "_", ["_", "username"], [/^(\d+)\.\w+$/, "filename"]],
                (m) => ({ ...m, workId: m.filename[1] }),
            ),
            rubyArrayCase(
                ["_", "piccies", "user", ["_", "username"], [/^\d+$/, "workId"], "**"],
                (m) => ({ ...m, workId: m.workId[0] }),
            ),
            rubyArrayCase(
                ["_", [/^pic\w*-(\d+)/, "filename"]],
                (m) => ({ workId: m.filename[1] }),
            ),
            rubyArrayCase(
                ["thumbs", "thumb.php"],
                () => url.searchParams.has("pid"),
                () => ({ workId: url.searchParams.get("pid") }),
            ),
        );

        if (username && workId) {
            return `https://www.hentai-foundry.com/pictures/user/${username}/${workId}`;
        }
        if (workId) return `https://www.hentai-foundry.com/pic-${workId}`;
        return url.toString();
    },
    imgur (url) {
        const { pathSegments } = splitUrl(url);
        const { albumId, imageId } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(
                [[/^\w+\.(jpeg|jpg|png|gif|gifv|webp|avif|webm|mp4)$/i, "file"]],
                (m) => ({ imageId: m.file[0].match(/^(\w{7}|\w{5})/)?.[1] }),
            ),
            rubyArrayCase(
                ["download", ["_", "imageId"], "**"],
            ),
            rubyArrayCase(
                [[["gallery", "a"]], ["_", "file"], "**"],
                (m) => ({ albumId: m.file.split("-").at(-1) }),
            ),
            rubyArrayCase(
                ["t", "_", ["_", "albumId"]],
            ),
            rubyArrayCase(
                [[/\w{5,7}$/i, "ending"]],
                (m) => ({ imageId: m.ending[0] }),
            ),
        );

        if (albumId) return `https://imgur.com/a/${albumId}`;
        if (imageId) return `https://imgur.com/${imageId}`;
        return url.toString();
    },
    newGrounds (url) {
        const { pathSegments } = splitUrl(url);
        const { username, title, videoId } = rubyArraySwitch(
            [url.hostname, ...pathSegments],
            rubyArrayCase(
                ["www.newgrounds.com", "art", "view", ["_", "username"], ["_", "title"]],
            ),
            rubyArrayCase(
                ["www.newgrounds.com", "portal", [["view", "video"]], ["_", "videoId"]],
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["art.ngfiles.com", [["medium_views", "images"]], "_", [/^(\d+)_(\d+)_([^_]+)_(.*)\.([\da-f]{32})\.\w+$/, "reg"]],
                () => ({}), // images with hash cannot be resolved
            ),
            rubyArrayCase(
                ["art.ngfiles.com", "images", "_", [/^(\d+)_([^_]+)_(.*)\.\w+$/, "reg"]],
                (m) => ({
                    username: m.reg[2],
                    title: m.reg[3],
                }),
            ),
        );

        if (username && title) {
            return `https://www.newgrounds.com/art/view/${username}/${title}`;
        }
        if (videoId) return `https://www.newgrounds.com/portal/view/${videoId}`;
        return url.toString();
    },
    nijie (url) {
        const { subdomain, domain, pathSegments } = splitUrl(url);
        // eslint-disable-next-line prefer-const
        let { workId, filename } = rubyArraySwitch(
            [domain, ...pathSegments],
            rubyArrayCase(
                ["nijie.info", [["view.php", "view_popup.php"]]],
                () => url.searchParams.has("id"),
                () => ({ workId: url.searchParams.get("id") }),
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["_", /^\d{2}$/, "nijie", /^\d{2}$/, /^\d{2}$/, ["_", "userId"], "illust", ["_", "filename"]],
                () => subdomain.startsWith("pic"),
                (m) => m,
            ),
            rubyArrayCase(
                ["**", "nijie_picture", "**", ["_", "filename"]],
                () => subdomain.startsWith("pic"),
                (m) => m,
            ),
        );

        if (!workId && filename) {
            ({ workId } = rubyArraySwitch(
                filename.replace(/\.\w+$/, "").split("_"),
                rubyArrayCase(
                    [[/^\d+$/, "workId"], /^\d+$/, [/^\d+$/, "userId"], [/^\d{14}$/, "time"]],
                    (m) => m.workId[0] !== "0",
                    (m) => ({ workId: m.workId[0] }),
                ),
                rubyArrayCase(
                    [[/^\d+$/, "workId"], [/^\d+$/, "userId"], [/^\d{14}$/, "time"], /^\d+$/],
                    (m) => ({ workId: m.workId[0] }),
                ),
                rubyArrayCase(
                    [[/^\d+$/, "workId"], /^\d+$/, /^[\da-f]+$/, /^[\da-f]+$/],
                    (m) => m.workId[0] !== "0",
                    (m) => ({ workId: m.workId[0] }),
                ),
            ));
        }

        if (workId) return `https://nijie.info/view.php?id=${workId}`;
        return url.toString();
    },
    patreon (url) {
        const { pathSegments } = splitUrl(url);
        const { postId } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(["_", "patreon-media", "p", "post", ["_", "postId"], "**"]),
        );

        if (postId) return `https://www.patreon.com/posts/${postId}`;
        return url.toString();
    },
    pornhub (url) {
        const viewKey = url.searchParams.get("viewkey")
            || safeMatchMemoized(url.pathname, /^\/embed\/([\w-]+)$/i, 1)
            || safeMatchMemoized(url.pathname, /^\/view_video\.php\/([\w-]+)$/i, 1);

        if (viewKey) {
            return `https://www.pornhub.com/view_video.php?viewkey=${viewKey}`;
        }

        return `https://www.pornhub.com${url.pathname}`;
    },
    pixiv (url) {
        const { subdomain, domain, pathSegments } = splitUrl(url);
        const isImageUrl = url.hostname === "i.pximg.net"
            || url.hostname === "i-f.pximg.net"
            || /^(i\d+|img\d+)\.pixiv\.net$/.test(url.hostname);
        let match = rubyArraySwitch(
            [subdomain, domain, ...pathSegments],
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["**", [["img-original", "img-master", "img-zip-ugoira", "img-inf", "custom-thumb", "novel-cover-original", "novel-cover-master"], "imageType"], "img", ["_", "year"], ["_", "month"], ["_", "day"], ["_", "hour"], ["_", "min"], ["_", "sec"], ["_", "filename"]],
                () => isImageUrl,
                (m) => m,
            ),
            rubyArrayCase(
                ["**", "img", ["_", "username"], ["_", "filename"]],
                () => isImageUrl,
                (m) => m,
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "**", "artwork", ["_", "workId"]],
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "novel", "show.php"],
                () => url.searchParams.has("id"),
                () => ({ novelId: url.searchParams.get("id") }),
            ),
            rubyArrayCase(
                ["embed", "pixiv.net", "novel.php"],
                () => url.searchParams.has("id"),
                () => ({ novelId: url.searchParams.get("id") }),
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "novel", "series", [/^\d+$/, "novelSeriesId"]],
                (m) => ({ novelSeriesId: m.novelSeriesId[0] }),
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "i", ["_", "workId"]],
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "member_illust.php"],
                () => url.searchParams.has("illust_id"),
                () => ({ workId: url.searchParams.get("illust_id") }),
            ),
        );

        if (match.filename) {
            match = {
                ...match,
                ...rubyArraySwitch(
                    match.filename.replace(/\.\w+$/, "").split("_"),
                    rubyArrayCase(
                        [[/^\d+$/, "workId"], /^p\d+$/, "**"],
                        (m) => ({ workId: m.workId[0] }),
                    ),
                    rubyArrayCase(
                        [[/^\d+$/, "workId"], "big", /^p\d+$/],
                        (m) => ({ workId: m.workId[0] }),
                    ),
                    rubyArrayCase(
                        [[/^(?:ci)?(\d+)$/, "novelId"], /^[\da-f]{32}$/, "**"],
                        (m) => ({ novelId: m.novelId[1] }),
                    ),
                    rubyArrayCase(
                        [[/^sci(\d+)$/, "novelSeriesId"], /^[\da-f]{32}$/, "**"],
                        (m) => ({ novelSeriesId: m.novelSeriesId[1] }),
                    ),
                    rubyArrayCase(
                        [[/^\d+$/, "workId"], "**"],
                        (m) => ({ workId: m.workId[0] }),
                    ),
                ),
            };
        }

        if (match.workId) return `https://www.pixiv.net/artworks/${match.workId}`;
        if (match.novelId) return `https://www.pixiv.net/novel/show.php?id=${match.novelId}`;
        if (match.novelSeriesId) return `https://www.pixiv.net/novel/series/${match.novelSeriesId}`;
        return url.toString();
    },
    redgifs (url) {
        const clipId = safeMatchMemoized(url.pathname, /^\/(?:watch|ifr)\/([\w-]+)$/i, 1)
            || safeMatchMemoized(url.pathname, /^\/([\w-]+)$/i, 1);

        if (clipId) return `https://www.redgifs.com/watch/${clipId}`;

        return `https://www.redgifs.com${url.pathname}`;
    },
    weibo (url) {
        const { subdomain, domain, pathSegments } = splitUrl(url);

        const { imgBase62Id, imgLongId, userShortId } = rubyArraySwitch(
            [subdomain, domain, ...pathSegments],
            rubyArrayCase(
                ["tw", "weibo.com", /^\w+$/, [/^\d+$/, "imgLongId"]],
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["_", [["weibo.com", "weibo.cn"]], [/^\d+$/, "userShortId"], [/^\w+$/, "imgBase62Id"]],
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["photo", "weibo.com", [/^\d+$/, "userShortId"], "_", "_", "_", [/^\d+$/, "imgLongId"], "**"],
            ),
            rubyArrayCase(
                ["_", [["weibo.com", "weibo.cn"]], "detail", [/^\d+$/, "imgLongId"]],
            ),
            rubyArrayCase(
                ["share.api", "weibo.cn", "share", [/^(\d+),(\d+)/, "img"]],
                (m) => ({ imgLongId: m.img[2] }),
            ),
            rubyArrayCase(
                ["m", "weibo.cn", "status", [/^\w+$/, "imgBase62Id"]],
            ),
        );

        if (imgBase62Id && userShortId) return `https://www.weibo.com/${userShortId}/${imgBase62Id}`;
        if (imgLongId) return `https://m.weibo.cn/detail/${imgLongId}`;
        if (imgBase62Id) return `https://m.weibo.cn/status/${imgBase62Id}`;

        return url.toString();
    },
    xhamster (url) {
        const canonicalPath = safeMatchMemoized(url.pathname, /^\/(?:videos?|movies?)\/[^/?#]+/i, 0)
            || safeMatchMemoized(url.pathname, /^\/videos\/.+-\d+(?:\/)?$/i, 0);

        if (canonicalPath) return `https://xhamster.com${canonicalPath}`;

        return `https://xhamster.com${url.pathname}`;
    },
    zerochan (url) {
        const { pathSegments } = splitUrl(url);
        const { workId } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(
                [[/^(full|\d+)$/, "size"], /\d{2}/, /\d{2}/, [/(\d+)\.(jpg|png|gif)$/, "file"]],
                (m) => ({ workId: m.file[1] }),
            ),
            rubyArrayCase(
                [[/^(.*?)\.(full|\d+)\.(\d+)\.(jpg|png|gif)$/, "file"]],
                (m) => ({ workId: m.file[3] }),
            ),
            rubyArrayCase(
                ["full", [/^\d+$/, "workId"]],
            ),
            rubyArrayCase(
                [[/^\d+$/, "reg"]],
                (m) => ({ workId: m.reg[0] }),
            ),
        );

        if (workId) return `https://www.zerochan.net/${workId}#full`;

        return url.toString();
    },
};

/**
 * @type {Record<string, UrlNormalizer>}
 */
const NORMALIZE_SOURCE_URL = {
    "art.ngfiles.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.newGrounds,
    },
    "www.deviantart.com": {
        path: /(^\/[\w-_]+\/art\/)|(^\/deviation\/)/,
        normalize: SOURCE_NORMALIZER.deviantArt,
    },
    ".deviantart.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.deviantArt,
    },
    ".deviantart.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.deviantArt,
    },
    "fantia.jp": {
        path: /^\/(posts|products)\/\d+$/,
        normalize: SOURCE_NORMALIZER.fantia,
    },
    ".fantia.jp": {
        valid: false,
        normalize: SOURCE_NORMALIZER.fantia,
    },
    "imgur.com": {
        path: /^(\/a)?\/\w+$/,
        params: /^$/, // no params
        normalize: SOURCE_NORMALIZER.imgur,
    },
    ".imgur.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.imgur,
    },
    ".nijie.info": {
        path: /^\/view\.php$/,
        normalize: SOURCE_NORMALIZER.nijie,
    },
    ".nijie.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.nijie,
    },
    ".nocookie.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.fandom,
    },
    "pictures.hentai-foundry.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.hentaiFoundry,
    },
    "thumbs.hentai-foundry.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.hentaiFoundry,
    },
    ".patreonusercontent.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.patreon,
    },
    "www.pornhub.com": {
        path: /^\/view_video\.php$/,
        params: /^\?viewkey=[\w-]+$/,
        normalize: SOURCE_NORMALIZER.pornhub,
    },
    ".pornhub.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.pornhub,
    },
    "www.pixiv.net": {
        path: /^(\/en)?\/(artworks\/\d+|novel\/show.php|novel\/series\/\d+)$/,
        params: /^(\?id=\d+)?$/,
        normalize: SOURCE_NORMALIZER.pixiv,
    },
    ".pixiv.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.pixiv,
    },
    ".pximg.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.pixiv,
    },
    "www.redgifs.com": {
        path: /^\/watch\/[\w-]+$/,
        params: /^$/,
        normalize: SOURCE_NORMALIZER.redgifs,
    },
    ".redgifs.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.redgifs,
    },
    ".sinaimg.cn": {
        valid: false,
        normalize: SOURCE_NORMALIZER.weibo,
    },
    ".weibo.cn": {
        path: /^\/(detail\/\d+|status\/\w+)$/,
        normalize: SOURCE_NORMALIZER.weibo,
    },
    "www.weibo.com": {
        path: /^\/\d+\/\w+$/,
        params: /^$/, // no params
        normalize: SOURCE_NORMALIZER.weibo,
    },
    ".weibo.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.weibo,
    },
    ".weibocdn.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.weibo,
    },
    "xhamster.com": {
        path: /^\/(?:videos?|movies?)\/.+/,
        params: /^$/,
        normalize: SOURCE_NORMALIZER.xhamster,
    },
    ".xhamster.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.xhamster,
    },
    ".zerochan.net": {
        path: /^\/\d+(#full)?$/,
        normalize: SOURCE_NORMALIZER.zerochan,
    },
};

/**
 * Normalizes URLs for profile matching
 * @param {string} sourceUrl
 * @returns {string}
 */
function normalizeSourceURL (sourceUrl) {
    const { url, error } = normalizeURL(sourceUrl, NORMALIZE_SOURCE_URL);
    if (error && !error.startsWith("Unsupported domain:")) {
        console.warn("[Cage Helper]:", error);
    }
    return url;
}

/** @typedef {{artist?:string, account?:string, site?:string, uid?:string, name?:string, aliases?:string[], softlink?:string, hardlink?:string, rip?:boolean, exists?:string|boolean, date?:number, datefailed?:number}} CageAccount */
/** @typedef {{artist_accounts?:CageAccount[], unsorted_accounts?:CageAccount[]}} CageSearchResult */

const cageCache = new Map();

/**
 * @param {string} key
 * @returns {CageSearchResult|null}
 */
function getCageCache (key) {
    const cached = cageCache.get(key);
    if (!cached) return null;
    if (cached.expiresAt < Date.now()) {
        cageCache.delete(key);
        return null;
    }
    return cached.value;
}

/**
 * @param {string} key
 * @param {CageSearchResult} value
 */
function setCageCache (key, value) {
    const ttl = SETTINGS.get("cache_lifetime") * 1000;
    cageCache.set(key, { value, expiresAt: Date.now() + ttl });
}

/**
 * @param {string} key
 */
function clearCageCache (key) {
    cageCache.delete(key);
}

/**
 * @param {Record<string, any>} payload
 * @returns {Promise<any>}
 */
function requestCage (payload, anchor, label) {
    if (!label && SETTINGS.get("show_background_cage_requests") && !document.hidden) {
        anchor = document.querySelector(".ex-cage-page-panel:not([hidden])") || undefined;
        label = payload.endpoint === "/artist/recent" ? "Sync recent artists" : payload.endpoint === "/categories" ? "Load artist categories"
            : payload.names ? `Refresh ${payload.names.length} artist records` : payload.urls ? `Check ${payload.urls.length} profile URLs`
            : payload.name ? `Look up ${payload.name}` : payload.url ? "Look up profile" : "Sync with CAGE";
    }
    if (!label) return sendCageRequest(payload);
    const update = showMessage(`Sending: ${label}`, anchor, "pending", 3600);
    return sendCageRequest(payload).then(result => {
        update(`CAGE replied: ${label}`, "success");
        return result;
    }, error => {
        update(`Not confirmed: ${label}. ${String(error.message || error).slice(0, 120)}`, "error", 4300);
        throw error;
    });
}
function sendCageRequest (payload) {
    const endpoint = payload.endpoint || "/search";
    const method = payload.method || "POST";
    const base = cageHttpUrl(CAGE_API_URL);
    if (!base || base.search || base.hash) return Promise.reject(new Error("Invalid CAGE API URL"));
    const url = `${base.href.replace(/\/+$/, "")}${endpoint}`;

    // Remove endpoint and method from payload before sending
    const { endpoint: _, method: __, ...actualPayload } = payload;

    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method,
            url,
            nocache: method === "GET",
            data: method === "POST" ? JSON.stringify(actualPayload) : undefined,
            headers: { "Content-Type": "application/json" },
            timeout: 10_000,
            onload: (response) => {
                if (response.status >= 200 && response.status < 300) {
                    try {
                        resolve(JSON.parse(response.responseText));
                    } catch (error) {
                        reject(error);
                    }
                } else {
                    reject(new Error(`CAGE request failed: ${response.status} ${response.statusText}`));
                }
            },
            onerror: () => reject(new Error("CAGE request failed: network error")),
            ontimeout: () => reject(new Error("CAGE request failed: timeout")),
            onabort: () => reject(new Error("CAGE request aborted")),
        });
    });
}

/**
 * @param {string} path
 * @param {Record<string, any>} payload
 * @returns {Promise<any>}
 */
const cageActionLabels = {
    "artist/toggle-favourite": p => p.favourite ? "Mark favourite" : "Remove favourite",
    "artist/update-category": p => `Set category: ${p.category}`,
    "artist/creation-category": p => `Set category: ${p.category ?? "None"}`,
    "artist/search-create": () => "Match and Download All",
    "account/search-create": () => "Match and Download All",
    "account/add-unsorted": () => "Download as Unsorted",
    "artist/attach-account": () => "Add to recent artist",
    "artist/refresh-danbooru": () => "Refresh Danbooru",
    "account/convert-to-artist": () => "Convert to artist",
    "account/rip": p => p.rip ? "Enable downloads" : "Disable downloads",
    "account/rip-now": () => "Download now",
    "show-account": () => "Show account in CAGE",
    "show-artist": () => "Show artist in CAGE",
};
async function requestCageAction (path, payload, timeout = 10_000, anchor, label) {
    const action = label || (cageActionLabels[path]?.(payload) ?? path);
    const profile = cageHttpUrl(payload.link || payload.softlink || payload.hardlink || "");
    const target = payload.name || payload.artist_name || payload.uid || (profile ? `${profile.hostname}${profile.pathname}` : "");
    const text = target ? `${action} · ${String(target).slice(0, 100)}` : action;
    const update = showMessage(`Sending: ${text}`, anchor, "pending", 3600);
    try {
        const response = await sendCageAction(path, payload, timeout);
        if (response?.ok === false || response?.error) throw new Error(response?.error || "CAGE rejected the request");
        const writing = !path.startsWith("show-");
        if (writing) {
            let patch;
            if (path === "artist/toggle-favourite" && typeof response?.favourite === "boolean") patch = {name: payload.name, favourite: response.favourite};
            if (path === "artist/update-category" && response?.ok === true) patch = {name: payload.name, category: response.category ?? null};
            cageAnnounceMatch(patch, false);
        }
        const detail = response?.status === "no_new_artist" ? "Existing category unchanged"
            : response?.status === "pending" ? "Saved for the new artist"
            : path === "artist/attach-account" && response?.ok === true ? (response.download_enabled ? "Added and set to download" : "Added; automatic download not enabled")
            : "CAGE accepted";
        update(`${detail}: ${text}`, "success");
        return response;
    } catch (error) {
        update(`Not confirmed: ${text}. ${String(error.message || error).slice(0, 120)}`, "error", 4300);
        throw error;
    }
}
function sendCageAction (path, payload, timeout) {
    const cleanPath = String(path || "").replace(/^\/+/, "");
    const base = cageHttpUrl(CAGE_API_URL);
    if (!base || base.search || base.hash) return Promise.reject(new Error("Invalid CAGE API URL"));
    const url = `${base.href.replace(/\/+$/, "")}/${cleanPath}`;
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: "POST",
            url,
            data: JSON.stringify(payload),
            headers: { "Content-Type": "application/json", ...(["artist/attach-account", "artist/creation-category"].includes(cleanPath) ? { "X-Cage-Helper": "1" } : {}) },
            timeout,
            onload: (response) => {
                if (response.status >= 200 && response.status < 300) {
                    try {
                        resolve(JSON.parse(response.responseText));
                    } catch (error) {
                        reject(error);
                    }
                } else {
                    let detail;
                    try { detail = JSON.parse(response.responseText)?.error; } catch { /* non-JSON */ }
                    reject(new Error(typeof detail === "string" ? detail : `CAGE request failed: ${response.status} ${response.statusText}`));
                }
            },
            onerror: () => reject(new Error("CAGE request failed: network error")),
            ontimeout: () => reject(new Error("CAGE request failed: timeout")),
            onabort: () => reject(new Error("CAGE request aborted")),
        });
    });
}

const cageLookupInFlight = new Map();
let cageOfflineUntil = 0;

function cageHttpUrl (value) {
    try {
        const url = new URL(String(value).trim());
        return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null;
    } catch { return null; }
}

function cageUrlCandidates (profileUrl) {
    const parsed = cageHttpUrl(profileUrl);
    if (!parsed) return [];
    parsed.hash = "";
    const raw = parsed.href;
    // Keep case and query parameters (e.g. Patreon user IDs and YouTube playlists).
    const variants = [raw];
    if (!parsed.search) {
        const normalized = parsed.pathname.toLowerCase() === parsed.pathname ? normalizeProfileURL(raw) : null;
        if (normalized) variants.push(normalized);
        if (/^(?:(?:www|mobile)\.)?twitter\.com$/.test(parsed.hostname)) {
            parsed.hostname = "x.com";
            variants.push(parsed.href);
        }
    }
    return [...new Set(variants)];
}

function cageHasMatch (results) {
    return Boolean(results && (results.artist_accounts.length || results.unsorted_accounts.length));
}

function cageValidResult (result) {
    return Array.isArray(result?.artist_accounts) && Array.isArray(result?.unsorted_accounts);
}

async function findCageByUrl (profileUrl, fresh = false, anchor) {
    const urls = cageUrlCandidates(profileUrl);
    if (!urls.length) return null;
    const cacheKey = `url:${getCageProfileUrlKey(profileUrl)}`;
    if (fresh) clearCageCache(cacheKey);
    const cached = getCageCache(cacheKey);
    if (cached && !fresh) return cached;
    if (cageLookupInFlight.has(cacheKey)) return cageLookupInFlight.get(cacheKey);
    if (!fresh && Date.now() < cageOfflineUntil) return null;
    const pending = (async () => {
        try {
            let result;
            if (urls.length === 1) {
                result = await requestCage({ url: urls[0] }, anchor, anchor ? "Look up this profile" : undefined);
                if (!cageValidResult(result)) throw new Error("Invalid CAGE lookup response");
            } else {
                const response = await requestCage({ urls }, anchor, anchor ? "Look up this profile" : undefined);
                const entries = urls.map(url => response?.results?.by_url?.[url]);
                if (!entries.every(cageValidResult)) throw new Error("Invalid CAGE batch lookup response");
                result = {
                    artist_accounts: dedupeCageAccounts(entries.flatMap(entry => entry.artist_accounts)),
                    unsorted_accounts: dedupeCageAccounts(entries.flatMap(entry => entry.unsorted_accounts)),
                };
            }
            cageOfflineUntil = 0;
            if (cageHasMatch(result)) setCageCache(cacheKey, result);
            return result;
        } catch (error) {
            cageOfflineUntil = Date.now() + 5000;
            console.warn("[Cage Helper] CAGE lookup unavailable", error);
            return null;
        }
    })();
    cageLookupInFlight.set(cacheKey, pending);
    try { return await pending; }
    finally { cageLookupInFlight.delete(cacheKey); }
}

/**
 * @param {string} artistName
 * @returns {Promise<{ artists?: Array<{ name?: string, category?: string, aliases?: string[], accounts?: CageAccount[] }> }|null>}
 */
async function findCageByName (artistName) {
    const normalizedName = artistName.trim();
    if (!normalizedName) return null;
    const cacheKey = `name:${normalizedName.toLowerCase()}`;
    const cached = getCageCache(cacheKey);
    // Only use cache if results are non-empty (have actual matches)
    if (cached && cached.artists?.length > 0) {
        return cached;
    }
    try {
        const results = await requestCage({ name: normalizedName });
        if (!Array.isArray(results?.artists)) throw new Error("Invalid CAGE artist lookup response");
        // Only cache non-empty results
        if (results && results.artists?.length > 0) {
            setCageCache(cacheKey, results);
        }
        return results;
    } catch (error) {
        console.error("[Cage Helper]: CAGE name lookup failed", error);
        return null;
    }
}

/** @param {CageAccount} account */
function getCageAccountDisplay (account) {
    if (account.account) return account.account;
    const name = account.name || account.uid || "Unknown";
    const site = account.site || "Unknown";
    return `${name} (${site})`;
}

/** @param {CageAccount} account */
function getCageAccountStatusClass (account) {
    const existsValue = account?.exists;
    const existsState = existsValue === true || existsValue === "Ripped" || existsValue === "Recheck" || existsValue === "Ripping";

    if (account?.datefailed) return "ex-cage-status-red";
    if (existsValue === "Recheck") return "ex-cage-status-failed";
    if (existsValue === "Ripping") return "ex-cage-status-ripping";
    if (existsValue === "Ripped") return "ex-cage-status-ripped";
    if (existsState) {
        return account?.rip ? "ex-cage-status-purple" : "ex-cage-status-black";
    }
    return account?.rip ? "ex-cage-status-purple-muted" : "ex-cage-status-grey";
}

/** @param {CageAccount} account */
function getCageRipToggleIcon (account) {
    return account?.rip ? "✖" : "⭳";
}

/**
 * @param {CageAccount} account
 * @param {boolean} rip
 */
async function setCageAccountRipStatus (account, rip, anchor) {
    return requestCageAction("account/rip", {
        site: account?.site ?? null,
        uid: account?.uid ?? null,
        hardlink: account?.hardlink ?? null,
        softlink: account?.softlink ?? null,
        rip: Boolean(rip),
    }, undefined, anchor);
}

/** Get contrasting text color for button (inverted/monochrome) */
function getContrastingTextColor (bgColor) {
    // Default to white if can't determine
    if (!bgColor) return "#ffffff";

    // Simple approach: if background is light, use dark; if dark, use light
    // For a + button with high contrast, use white on dark, dark on light
    return "#ffffff";  // Use white for + button in most cases
}

/**
 * Create HTML for account rip toggle buttons
 * @param {CageAccount} account
 * @param {number} index
 * @returns {string}
 */
function createAccountRipToggleHtml (account, index) {
    const link = account.hardlink || account.softlink || "";
    const label = _.escape(getCageAccountDisplay(account));
    const statusClass = getCageAccountStatusClass(account);
    const icon = getCageRipToggleIcon(account);
    const title = account?.rip ? "Unset rip" : "Set rip";
    const showRipNow = Boolean(account?.rip);
    return `
        <li>
            <button
                class="ex-cage-rip-toggle ${statusClass}"
                data-index="${index}"
                data-rip="${account?.rip ? "1" : "0"}"
                title="${title}"
            >${icon}</button>
            ${link
                ? `<a class="ex-cage-account-label ${statusClass}" href="${_.escape(link)}" target="_blank">${label}</a>`
                : `<span class="ex-cage-account-label ${statusClass}">${label}</span>`
            }
            ${showRipNow
                ? `<button class="ex-cage-rip-now ${statusClass}" data-index="${index}" title="Download now">▶︎</button>`
                : ""
            }
        </li>
    `;
}

/** @param {CageAccount[]} accounts */
function getCageArtistStatusClass (accounts) {
    let ripping = false;
    let empty = 0;
    let exists = 0;
    let toDownload = 0;
    let ripped = 0;
    let failed = 0;

    for (const account of accounts) {
        const existsValue = account?.exists;
        const existsState = existsValue === true || existsValue === "Ripped" || existsValue === "Recheck" || existsValue === "Ripping";

        if (existsValue === false) empty += 1;
        if (existsValue === "Ripped") ripped += 1;
        if (existsValue === "Ripping") ripping = true;
        if (existsState) exists += 1;
        if (account?.rip) toDownload += 1;
        if (account?.datefailed || existsValue === "Recheck") failed += 1;
    }

    if (ripping) return "ex-cage-artist-ripping";
    if (ripped === toDownload && ripped > 0) return "ex-cage-artist-ripped";
    if (failed > 0) return "ex-cage-artist-failed";
    if (exists > 0 && (toDownload > 0 || ripped > 0)) return "ex-cage-artist-purple";
    if (toDownload > 0 && exists === 0) return "ex-cage-artist-purple-muted";
    if (exists > 0) return "ex-cage-artist-black";
    return "ex-cage-artist-grey";
}

/** @param {CageAccount[]} accounts */
function dedupeCageAccounts (accounts) {
    const seen = new Set();
    const deduped = [];
    for (const account of accounts) {
        const key = `${account.site || ""}|${account.uid || ""}|${account.hardlink || account.softlink || ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(account);
    }
    return deduped;
}

/**
 * Rematch by showing a temporary refresh button and attempting re-search
 * @param {string} profileUrl The profile URL to rematch
 * @param {JQuery} $targetElement The element that has the cage results after it
 * @param {JQuery} $elementToReplace The cage result element to replace with refresh button
 */
function rematchCageResult (profileUrl, $targetElement, $elementToReplace) {
    if (!profileUrl || !$targetElement || $targetElement.length === 0 || !$elementToReplace || $elementToReplace.length === 0) return;

    const profileKey = getCageProfileUrlKey(profileUrl);
    const $tempRefresh = createCageTempRefresh(profileKey);

    $elementToReplace.replaceWith($tempRefresh);

    const doRematch = () => {
        const normalizedUrl = getCageProfileUrlKey(profileUrl);
        if (normalizedUrl) {
            const cacheKey = `url:${normalizedUrl}`;
            clearCageCache(cacheKey);
            console.log("[Cage Helper]: Cleared cache for:", cacheKey);
        }

        console.log("[Cage Helper]: Fetching fresh results for:", profileUrl);
        return findCageByUrl(profileUrl).then(results => {
            const $activeRefreshes = $(".ex-cage-temp-refresh").filter((_, el) => $(el).attr("data-profile-url") === profileKey);
            if (results && (results.artist_accounts?.length > 0 || results.unsorted_accounts?.length > 0) && $activeRefreshes.length > 0) {
                replaceAllProfileUrlPlaceholdersWithMatches(profileUrl, results, {});
                cageAnnounceMatch();
            }
        }).catch(error => console.error("[Cage Helper]: Rematch failed", error));
    };

    setTimeout(doRematch, 2000);
    setTimeout(() => {
        const $activeRefreshes = $(".ex-cage-temp-refresh").filter((_, el) => $(el).attr("data-profile-url") === profileKey);
        if ($activeRefreshes.length > 0) {
            doRematch();
        }
    }, 5000);
    setTimeout(() => {
        const $activeRefreshes = $(".ex-cage-temp-refresh").filter((_, el) => $(el).attr("data-profile-url") === profileKey);
        if ($activeRefreshes.length > 0) {
            doRematch();
        }
    }, 10000);
}

/**
 * Replace temp refresh button with matched results using the standard addCageMatches flow
 * @param {JQuery} $tempRefresh The temporary refresh button to replace
 * @param {CageSearchResult} results The search results to render
 * @param {TranslationOptionsFull} options Translation options
 */
async function replaceTempRefreshWithMatches ($tempRefresh, results, options) {
    if (!$tempRefresh || $tempRefresh.length === 0) return;

    console.log("[Cage Helper]: Replacing temp refresh with matches:", results);

    const refreshElements = $tempRefresh.toArray();
    for (const refreshElement of refreshElements) {
        const $refresh = $(refreshElement);
        if (!$refresh.parent().length) continue;

        const $tempTarget = $('<span class="ex-cage-ui-temp-target"></span>');
        $refresh.replaceWith($tempTarget);
        await addCageMatches($tempTarget, results, options);
        $tempTarget.remove();
    }
}

/**
 * Create a stable profile URL key for shared placeholder updates.
 * @param {string} profileUrl
 * @returns {string}
 */
function getCageProfileUrlKey (profileUrl) {
    const urls = Array.isArray(profileUrl) ? profileUrl : [profileUrl];
    return urls.map(value => {
        const url = cageHttpUrl(value);
        if (!url) return "";
        url.hash = "";
        if (/^(?:(?:www|mobile)\.)?(?:twitter|x)\.com$/i.test(url.hostname)) {
            url.hostname = "x.com";
            url.pathname = url.pathname.toLowerCase();
        }
        url.pathname = url.pathname.replace(/\/+$/, "") || "/";
        return url.href;
    }).filter(Boolean).join("|");
}

/**
 * Create a standard refresh placeholder for a shared profile URL.
 * @param {string} profileUrl
 * @returns {JQuery}
 */
function createCageTempRefresh (profileUrl) {
    const escapedUrl = _.escape(profileUrl);
    return $(
        `<span class="ex-cage-temp-refresh" data-profile-url="${escapedUrl}" style="display: inline-block;">
            <button style="background: none; color: inherit; border: none; padding: 0; cursor: pointer; font-size: 14px; font-family: system-ui, -apple-system, sans-serif;">🗘</button>
        </span>`
    );
}

/**
 * Replace all no-match placeholders for the same profile URL with temporary refresh indicators.
 * @param {string} profileUrl
 * @param {JQuery} $fallbackElement
 * @returns {JQuery}
 */
function replaceAllCageNoMatchWithTempRefresh (profileUrl, $fallbackElement) {
    const profileKey = getCageProfileUrlKey(profileUrl);
    const $tempRefreshes = $();
    const $noMatchTags = $(".ex-cage-no-match").filter((_, el) => $(el).attr("data-profile-url") === profileKey);

    if ($noMatchTags.length > 0) {
        $noMatchTags.each((_, el) => {
            const $tempRefresh = createCageTempRefresh(profileKey);
            $(el).replaceWith($tempRefresh);
            $tempRefreshes.push($tempRefresh[0]);
        });
    } else if ($fallbackElement && $fallbackElement.length > 0) {
        const $tempRefresh = createCageTempRefresh(profileKey);
        $fallbackElement.replaceWith($tempRefresh);
        $tempRefreshes.push($tempRefresh[0]);
    }

    return $tempRefreshes;
}

/**
 * Replace all refresh placeholders for the same profile URL with matched results.
 * @param {string} profileUrl
 * @param {CageSearchResult} results
 * @param {TranslationOptionsFull} options
 */
async function replaceAllProfileUrlPlaceholdersWithMatches (profileUrl, results, options) {
    const profileKey = getCageProfileUrlKey(profileUrl);
    const $refreshes = $(".ex-cage-temp-refresh").filter((_, el) => $(el).attr("data-profile-url") === profileKey);
    if ($refreshes.length === 0) return;
    await replaceTempRefreshWithMatches($refreshes, results, options);
}

/**
 * @param {JQuery} $target
 * @param {CageSearchResult} results
 * @param {TranslationOptionsFull} options
 */
async function addCageMatches ($target, results, options, sourceProfileUrl, refreshProfile) {
    const artistAccounts = results.artist_accounts || [];
    const unsortedAccounts = results.unsorted_accounts || [];

    if (artistAccounts.length === 0 && unsortedAccounts.length === 0) return;

    // Create or reuse inline container for CAGE results
    let $cageContainer = $target.nextAll(".ex-cage-results-container").first();
    if ($cageContainer.length === 0) {
        $cageContainer = $(noIndents/* HTML */`
            <span class="ex-cage-results-container"></span>
        `);
        $target.after($cageContainer);
    }

    // Group artist accounts by artist name
    const artistMatches = {};
    for (const account of artistAccounts) {
        if (account.artist) {
            if (!artistMatches[account.artist]) {
                artistMatches[account.artist] = [];
            }
            artistMatches[account.artist].push(account);
        }
    }

    // Add artist matches with popup
    for (const artistName in artistMatches) {
        const alreadyRendered = () => [...$cageContainer[0].querySelectorAll(".ex-cage-artist-name[data-artist]")]
            .some(tag => tag.dataset.artist === artistName.toLowerCase());
        if (alreadyRendered()) continue;

        let accounts = artistMatches[artistName];
        const full = await findCageByName(artistName);
        if (!$cageContainer[0].isConnected) return;
        if (alreadyRendered()) continue;
        const fullArtists = full?.artists || [];
        let matchedArtist = fullArtists.find((artist) =>
            (artist?.name || "").toLowerCase() === artistName.toLowerCase()
        ) || {name: artistName};

        if (matchedArtist?.accounts?.length) {
            accounts = matchedArtist.accounts;
        }
        accounts = dedupeCageAccounts(accounts);

        let artistStatusClass = getCageArtistStatusClass(accounts);
        const nameFormat = SETTINGS.get("artist_name_format");
        const getArtistNameHtml = () => {
            const displayName = nameFormat === "short" ? "✓" : _.escape(artistName);
            const favouriteInline = matchedArtist?.favourite ? `<span class="ex-cage-artist-favourite-inline" title="Favourite"> ♥</span>` : "";
            return `${displayName}${favouriteInline}`;
        };
        const $artistTag = $(noIndents/* HTML */`
            <span class="ex-cage-artist-full">
                <span class="ex-cage-artist-name ${artistStatusClass}" data-artist="${_.escape(artistName.toLowerCase())}"></span>
            </span>
        `);
        $artistTag.find(".ex-cage-artist-name").html(getArtistNameHtml());

        const $artistNameSpan = $artistTag.find(".ex-cage-artist-name")[0];
        let repaintPopup;
        let signature = JSON.stringify([matchedArtist, accounts]);
        cageStartSync();
        cageArtistViews.set($artistNameSpan, {name: artistName, apply(record, patch) {
            const next = patch ? {...matchedArtist, ...record} : record;
            const nextAccounts = patch || !Array.isArray(next.accounts) ? accounts : dedupeCageAccounts(next.accounts);
            const digest = JSON.stringify([next, nextAccounts]);
            if (digest === signature) { repaintPopup?.(); return; }
            signature = digest;
            matchedArtist = next;
            accounts = nextAccounts;
            $artistNameSpan.classList.remove(artistStatusClass);
            artistStatusClass = getCageArtistStatusClass(accounts);
            $artistNameSpan.classList.add(artistStatusClass);
            $artistTag.find(".ex-cage-artist-name").html(getArtistNameHtml());
            repaintPopup?.();
        }});
        addTooltip($artistNameSpan, (tip) => {
            tip.content.textContent = "";
            const renderArtistPopup = () => {
                const displayedAccounts = accounts;
                const currentCategory = matchedArtist?.category || null;
                const displayCategory = currentCategory ? String(currentCategory).toLowerCase() : "none";
                const isFavourite = Boolean(matchedArtist?.favourite);
                const categoryHtml = `<span class="ex-cage-artist-popup-category" title="Click to change category">(${_.escape(displayCategory)})</span>`;
                const favouriteButtonHtml = `<button class="ex-cage-artist-popup-favourite ${isFavourite ? "is-favourite" : ""}" data-action="toggle-favourite" title="${isFavourite ? "Remove favourite" : "Mark favourite"}">${isFavourite ? "♥" : "♡"}</button>`;

                // Determine which buttons to show
                const hasDanbooru = matchedArtist?.danbooru ? true : false;
                const buttons = [];

                buttons.push({ label: "🔍︎", action: "show-artist", className: "ex-cage-popup-button-fixed" });

                if (hasDanbooru) {
                    buttons.push({ label: "Refresh Danbooru", action: "refresh-danbooru" });
                }
                buttons.push({ label: "Match and Download All ", action: "search-create" });

                const buttonsHtml = buttons.length > 0 ? `
                    <div class="ex-cage-popup-buttons">
                        ${buttons.map(btn => `<button class="ex-cage-popup-button ${btn.className || ""}" data-action="${btn.action}">${_.escape(btn.label)}</button>`).join("")}
                    </div>
                ` : "";

                const $popup = $(noIndents/* HTML */`
                    <div class="ex-cage-artist-popup">
                        <div class="ex-cage-artist-popup-title ${artistStatusClass}">
                            <span class="ex-cage-artist-popup-title-name">${_.escape(artistName)}</span>
                            <span class="ex-cage-artist-popup-title-actions">
                                ${favouriteButtonHtml}
                                ${categoryHtml}
                                <span class="ex-cage-popup-settings-icon" title="Settings">⚙</span>
                            </span>
                        </div>
                        <ul>
                            ${displayedAccounts.map((acc, index) => createAccountRipToggleHtml(acc, index)).join("")}
                        </ul>
                        ${buttonsHtml}
                    </div>
                `);

                $popup.on("click", ".ex-cage-popup-settings-icon", (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (tip && tip.hide) tip.hide();
                    showSettings();
                });

                $popup.on("click", ".ex-cage-artist-popup-favourite", async (event) => {
                    event.preventDefault();
                    event.stopPropagation();

                    const nextFavourite = !Boolean(matchedArtist?.favourite);
                    const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                    button.disabled = true;

                    try {
                        const response = await requestCageAction("artist/toggle-favourite", {
                            name: artistName,
                            favourite: nextFavourite,
                        }, undefined, button);
                        if (matchedArtist) matchedArtist.favourite = Boolean(response?.favourite);
                        clearCageCache(`name:${artistName.toLowerCase()}`);

                        const $titleName = $popup.find(".ex-cage-artist-popup-title-name");
                        const $titleActions = $popup.find(".ex-cage-artist-popup-title-actions");
                        const $artistNameSpan = $artistTag.find(".ex-cage-artist-name");
                        if ($artistNameSpan.length) {
                            $artistNameSpan.html(getArtistNameHtml());
                        }
                        if ($titleName.length) {
                            $titleName.text(artistName);
                        }
                        if ($titleActions.length) {
                            $titleActions.html(`<button class="ex-cage-artist-popup-favourite ${matchedArtist?.favourite ? "is-favourite" : ""}" data-action="toggle-favourite" title="${matchedArtist?.favourite ? "Remove favourite" : "Mark favourite"}">${matchedArtist?.favourite ? "♥" : "♡"}</button>${categoryHtml}<span class="ex-cage-popup-settings-icon" title="Settings">⚙</span>`);
                        }
                    } catch (error) {
                        console.error("[Cage Helper]: Favourite update failed", error);

                    } finally {
                        button.disabled = false;
                        repaintPopup?.();
                    }
                });

                $popup.on("click", ".ex-cage-artist-popup-category", async (event) => {
                    event.preventDefault();
                    event.stopPropagation();

                    try {
                        const categoriesResponse = await requestCage({ endpoint: "/categories", method: "GET" }, event.currentTarget, "Load artist categories");
                        const categories = categoriesResponse?.categories || [];

                        const $dropdown = $(
                            `<select class="ex-cage-category-dropdown" style="font-size: 10px; padding: 2px; border: 1px solid #ccc; border-radius: 3px; background: white; padding-right: 22px;">
                                ${categories.map(cat => `<option value="${_.escape(cat)}" ${cat === (currentCategory || "None") ? "selected" : ""}>${_.escape(cat)}</option>`).join("")}
                            </select>`
                        );

                        const $categorySpan = $(event.currentTarget);
                        $categorySpan.replaceWith($dropdown);
                        $dropdown.focus();

                        $dropdown.on("change", async () => {
                            const newCategory = $dropdown.val();
                            try {
                                await requestCageAction("artist/update-category", {
                                    name: artistName,
                                    category: newCategory,
                                }, undefined, $dropdown[0]);

                                const updatedCategory = newCategory === "None" ? null : newCategory;
                                if (matchedArtist) matchedArtist.category = updatedCategory;
                                clearCageCache(`name:${artistName.toLowerCase()}`);

                                tip.content.textContent = "";
                                tip.content.appendChild(renderArtistPopup()[0]);
                            } catch (error) {
                                console.error("[Cage Helper]: Category update failed", error);

                                tip.content.textContent = "";
                                tip.content.appendChild(renderArtistPopup()[0]);
                            }
                        });

                        $dropdown.on("blur", () => {
                            tip.content.textContent = "";
                            tip.content.appendChild(renderArtistPopup()[0]);
                        });
                    } catch (error) {
                        console.error("[Cage Helper]: Failed to load categories", error);
                        // The category request notice already shows the error.
                    }
                });

                $popup.on("click", ".ex-cage-rip-toggle", async (event) => {
                    event.preventDefault();
                    event.stopPropagation();

                    const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                    const $button = $(button);
                    const index = Number($button.attr("data-index"));
                    const current = $button.attr("data-rip") === "1";
                    const next = !current;

                    const account = displayedAccounts[index];
                    if (!account) return;

                    button.disabled = true;
                    try {
                        await setCageAccountRipStatus(account, next, button);
                        account.rip = next;
                        $button.attr("data-rip", next ? "1" : "0");
                        $button.text(getCageRipToggleIcon(account));
                        $button.attr("title", next ? "Unset rip" : "Set rip");

                        const statusClass = getCageAccountStatusClass(account);
                        const $label = $button.closest("li").find(".ex-cage-account-label");
                        const $toggleButton = $button.closest("li").find(".ex-cage-rip-toggle");
                        const $ripNowButton = $button.closest("li").find(".ex-cage-rip-now");
                        const classesToRemove = "ex-cage-status-red ex-cage-status-failed ex-cage-status-ripping ex-cage-status-ripped ex-cage-status-purple-muted ex-cage-status-grey ex-cage-status-purple ex-cage-status-black";
                        $label.removeClass(classesToRemove);
                        $label.addClass(statusClass);
                        $toggleButton.removeClass(classesToRemove);
                        $toggleButton.addClass(statusClass);
                        $ripNowButton.removeClass(classesToRemove);
                        $ripNowButton.addClass(statusClass);

                        if (next) {
                            if ($ripNowButton.length === 0) {
                                $label.after(`<button class="ex-cage-rip-now ${statusClass}" data-index="${index}" title="Download now">▶︎</button>`);
                            }
                        } else {
                            $ripNowButton.remove();
                        }
                    } catch (error) {
                        console.error("[Cage Helper]: CAGE rip status update failed", error);

                    } finally {
                        button.disabled = false;
                        repaintPopup?.();
                    }
                });

                $popup.on("click", ".ex-cage-rip-now", async (event) => {
                    event.preventDefault();
                    event.stopPropagation();

                    const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                    const $button = $(button);
                    const index = Number($button.attr("data-index"));
                    const account = displayedAccounts[index];
                    if (!account) return;

                    button.disabled = true;
                    try {
                        await requestCageAction("account/rip-now", {
                            site: account?.site ?? null,
                            uid: account?.uid ?? null,
                            hardlink: account?.hardlink ?? null,
                            softlink: account?.softlink ?? null,
                        }, undefined, button);
                    } catch (error) {
                        console.error("[Cage Helper]: CAGE rip-now failed", error);

                    } finally {
                        button.disabled = false;
                        repaintPopup?.();
                    }
                });

                $popup.on("click", ".ex-cage-popup-button", (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                    const action = $(button).attr("data-action");
                    const $artistNameElement = $popup.closest(".ex-cage-artist-popup").prev() || $artistTag;
                    const noticeSource = cageNoticeAnchor(button, tip.target);

                    // Close the popup immediately
                    if (tip && tip.hide) tip.hide();

                    // Fire action in background without waiting
                    if (action === "refresh-danbooru") {
                        const link = matchedArtist?.links?.[0] || "";
                        requestCageAction("artist/refresh-danbooru", {
                            artist_name: artistName
                        }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Refresh danbooru failed", error));
                        rematchCageResult(link, $target, $artistTag);
                    } else if (action === "show-artist") {
                        requestCageAction("show-artist", {
                            artist_name: artistName
                        }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Show artist failed", error));
                    } else if (action === "search-create") {
                        const link = matchedArtist?.links?.[0] || "";
                        requestCageAction("artist/search-create", {
                            artist_name: artistName,
                            link: link
                        }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Match and Download All  failed", error));
                        if (link) rematchCageResult(link, $target, $artistTag);
                    }
                });

                return $popup;
            };

            let painted;
            repaintPopup = () => {
                if (!tip.tooltip.isConnected) { repaintPopup = undefined; return; }
                if (painted === signature || tip.content.querySelector("select, button:disabled, :focus")) return;
                painted = signature;
                tip.content.replaceChildren(renderArtistPopup()[0]);
            };
            repaintPopup();
            void cageRefreshArtistOnHover(artistName).catch(error =>
                console.warn("[Cage Helper] Artist details refresh failed", error));
        }, { preferAbove: true });

        $cageContainer.append($artistTag);
    }

    // Add unsorted account matches with full popup
    for (const account of unsortedAccounts) {
        const key = `${account.site || ""}|${account.uid || ""}|${account.hardlink || account.softlink || ""}`;
        if ($cageContainer.find(`.ex-cage-unsorted-account[data-key="${_.escape(key)}"]`).length > 0) {
            continue;
        }
        const statusClass = getCageAccountStatusClass(account);
        const $accountTag = $(noIndents/* HTML */`
            <span class="ex-cage-unsorted-account" data-key="${_.escape(key)}">
                <button type="button" class="ex-cage-account-asterisk ex-cage-unsorted-plus ${statusClass}" aria-label="Match and Download All" title="Match and Download All: ${_.escape(getCageAccountDisplay(account))}">+</button>
            </span>
        `);

        const plus = $accountTag.find(".ex-cage-unsorted-plus")[0];
        const profileUrl = sourceProfileUrl || account?.softlink || account?.hardlink;
        const profileKey = profileUrl && getCageProfileUrlKey(profileUrl);
        plus.addEventListener("click", async event => {
            if (!event.isTrusted) return;
            event.preventDefault();
            event.stopPropagation();
            if (!profileKey || plus.disabled) return;
            const existing = cageProfileActions.get(profileKey);
            plus.disabled = true;
            if (options.ruleName !== "CAGE page profile") plus.textContent = "…";
            let pending = existing;
            try {
                if (!pending) {
                    const creation = startCageMatchAndDownload(profileUrl, plus);
                    if (!creation) return;
                    pending = runCageProfileAction(profileUrl, "artist/search-create", creation, plus);
                    cageProfileActions.set(profileKey, pending);
                }
                const { result } = await pending;
                if (!result?.artist_accounts?.length) return;
                if (!existing) cageAnnounceMatch();
                if (!plus.isConnected) return;
                if (refreshProfile) await refreshProfile(result);
                else {
                    $accountTag.remove();
                    await addCageMatches($target, result, options);
                }
            } catch (error) {
                console.warn("[Cage Helper] Could not refresh the Unsorted badge", error);
            } finally {
                if (!existing && cageProfileActions.get(profileKey) === pending) cageProfileActions.delete(profileKey);
                plus.disabled = false;
                plus.textContent = "+";
            }
        });
        addTooltip(plus, (tip) => {
            tip.content.textContent = "";

            const $popup = $(noIndents/* HTML */`
                <div class="ex-cage-artist-popup">
                    <ul>
                        ${createAccountRipToggleHtml(account, 0)}
                    </ul>
                    <div class="ex-cage-popup-buttons">
                        <button class="ex-cage-popup-button ex-cage-popup-button-fixed" data-action="show-account">🔍︎</button>
                        <button class="ex-cage-popup-button" data-action="convert-to-artist">Convert to Artist</button>
                        <button class="ex-cage-popup-button" data-action="search-create">Match and Download All </button>
                    </div>
                </div>
            `);

            $popup.on("click", ".ex-cage-rip-toggle", async (event) => {
                event.preventDefault();
                event.stopPropagation();

                const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                const $button = $(button);
                const index = Number($button.attr("data-index")) || 0;
                const current = $button.attr("data-rip") === "1";
                const next = !current;

                button.disabled = true;
                try {
                    await setCageAccountRipStatus(account, next, button);
                    account.rip = next;
                    $button.attr("data-rip", next ? "1" : "0");
                    $button.text(getCageRipToggleIcon(account));
                    $button.attr("title", next ? "Unset rip" : "Set rip");

                    const statusClass = getCageAccountStatusClass(account);
                    const $label = $button.closest("li").find(".ex-cage-account-label");
                    const $toggleButton = $button.closest("li").find(".ex-cage-rip-toggle");
                    const $ripNowButton = $button.closest("li").find(".ex-cage-rip-now");
                    const classesToRemove = "ex-cage-status-red ex-cage-status-failed ex-cage-status-ripping ex-cage-status-ripped ex-cage-status-purple-muted ex-cage-status-grey ex-cage-status-purple ex-cage-status-black";
                    $label.removeClass(classesToRemove);
                    $label.addClass(statusClass);
                    $toggleButton.removeClass(classesToRemove);
                    $toggleButton.addClass(statusClass);
                    $ripNowButton.removeClass(classesToRemove);
                    $ripNowButton.addClass(statusClass);

                    if (next) {
                        if ($ripNowButton.length === 0) {
                            $label.after(`<button class="ex-cage-rip-now ${statusClass}" data-index="${index}" title="Download now">▶︎</button>`);
                        }
                    } else {
                        $ripNowButton.remove();
                    }
                } catch (error) {
                    console.error("[Cage Helper]: CAGE rip status update failed", error);

                } finally {
                    button.disabled = false;
                }
            });

            $popup.on("click", ".ex-cage-rip-now", async (event) => {
                event.preventDefault();
                event.stopPropagation();

                const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                button.disabled = true;
                try {
                    await requestCageAction("account/rip-now", {
                        site: account?.site ?? null,
                        uid: account?.uid ?? null,
                        hardlink: account?.hardlink ?? null,
                        softlink: account?.softlink ?? null,
                    }, undefined, button);
                } catch (error) {
                    console.error("[Cage Helper]: CAGE rip-now failed", error);

                } finally {
                    button.disabled = false;
                }
            });

            $popup.on("click", ".ex-cage-popup-button", (event) => {
                event.preventDefault();
                event.stopPropagation();
                const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                const action = $(button).attr("data-action");
                const accountKey = `${account.site || ""}|${account.uid || ""}|${account.hardlink || account.softlink || ""}`;
                    const noticeSource = cageNoticeAnchor(button, tip.target);

                // Close the popup immediately
                if (tip && tip.hide) tip.hide();

                // Fire action in background without waiting
                if (action === "convert-to-artist") {
                    const profileUrl = account?.softlink || account?.hardlink || "";
                    requestCageAction("account/convert-to-artist", {
                        site: account?.site ?? null,
                        uid: account?.uid ?? null,
                        hardlink: account?.hardlink ?? null,
                        softlink: account?.softlink ?? null,
                    }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Convert to artist failed", error));
                    rematchCageResult(profileUrl, $target, $accountTag);
                } else if (action === "show-account") {
                    requestCageAction("show-account", {
                        site: account?.site ?? null,
                        uid: account?.uid ?? null,
                        hardlink: account?.hardlink ?? null,
                        softlink: account?.softlink ?? null,
                    }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Show account failed", error));
                } else if (action === "search-create") {
                    const profileUrl = account?.softlink || account?.hardlink || "";
                    requestCageAction("account/search-create", {
                        site: account?.site ?? null,
                        uid: account?.uid ?? null,
                        hardlink: account?.hardlink ?? null,
                        softlink: account?.softlink ?? null,
                    }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Match and Download All  failed", error));
                    rematchCageResult(profileUrl, $target, $accountTag);
                }
            });

            tip.content.appendChild($popup[0]);
        });

        $cageContainer.append($accountTag);
    }
}

const CAGE_SYNC_KEY = `cage-library-changed:${CAGE_API_URL}`;
const cageWatchedBadges = new Map();
const cageArtistViews = new Map();
const cageArtistFreshAt = new Map();
const cageArtistInFlight = new Set();
let cageSyncEpoch = 0;
const cageArtistKey = name => String(name || "").toLowerCase();
function cageArtistApply(name, record, patch = false) {
    const key = cageArtistKey(name);
    if (!patch) cageArtistFreshAt.set(key, Date.now());
    const cached = getCageCache(`name:${key}`);
    if (!patch && !cached) setCageCache(`name:${key}`, {artists: [record]});
    else if (cached?.artists) {
        const exists = cached.artists.some(artist => cageArtistKey(artist.name) === key);
        const artists = cached.artists.map(artist => cageArtistKey(artist.name) === key ? (patch ? {...artist, ...record} : record) : artist);
        if (!exists && !patch) artists.unshift(record);
        setCageCache(`name:${key}`, {artists});
    }
    for (const [node, view] of cageArtistViews) {
        if (!node.isConnected) { cageArtistViews.delete(node); continue; }
        if (cageArtistKey(view.name) === key) view.apply(record, patch);
    }
}
async function cageSyncArtistViews(epoch) {
    const all = new Map();
    for (const [node, view] of cageArtistViews) {
        if (!node.isConnected) cageArtistViews.delete(node);
        else all.set(cageArtistKey(view.name), view.name);
    }
    const names = [...all.values()];
    for (let start = 0; start < names.length; start += 20) {
        const batch = names.slice(start, start + 20);
        const response = await requestCage({names: batch});
        if (epoch !== cageSyncEpoch) return;
        const byName = response?.results?.by_name;
        if (!byName) return;
        for (const name of batch) {
            const exact = byName[name]?.artists?.find(artist => cageArtistKey(artist.name) === cageArtistKey(name));
            if (exact) cageArtistApply(name, exact);
            else if (Array.isArray(byName[name]?.artists)) clearCageCache(`name:${cageArtistKey(name)}`);
        }
    }
}
async function cageRefreshArtistOnHover(name) {
    const key = cageArtistKey(name);
    if (Date.now() < cageOfflineUntil || cageArtistInFlight.has(key) || Date.now() - (cageArtistFreshAt.get(key) || 0) < 2200) return;
    const epoch = cageSyncEpoch;
    cageArtistInFlight.add(key);
    try {
        const response = await requestCage({name});
        if (epoch !== cageSyncEpoch) return;
        const exact = response?.artists?.find(artist => cageArtistKey(artist.name) === key);
        if (exact) cageArtistApply(name, exact);
    } catch (error) { console.debug("[Cage Helper] Could not refresh artist details", error); }
    finally { cageArtistInFlight.delete(key); }
}
function cageAcceptChange(patch) {
    cageSyncEpoch++;
    // Discard cached artist and URL results, not existing DOM views.
    for (const key of cageCache.keys()) {
        if (!patch || key !== `name:${cageArtistKey(patch.name)}`) cageCache.delete(key);
    }
    if (patch && typeof patch.name === "string") cageArtistApply(patch.name, patch, true);
}
let cageRecentArtists = [];
let cageLibraryRevision;
let cageRecentRead;
let cageRecentUnsupported = false;
let cageSyncStarted = false;
let cageSyncTimer;
let cageSyncActive = false;
let cageSyncAgain = false;

function cageAnnounceMatch (patch, refreshPanel = true) {
    cageAcceptChange(patch);
    // Script storage bridges different website origins, including different tabs.
    try { GM_setValue(CAGE_SYNC_KEY, {nonce: `${Date.now()}:${Math.random()}`, patch: patch || null}); }
    catch (error) { console.warn("[Cage Helper] Could not broadcast match", error); }
    cageScheduleBadgeSync();
    if (refreshPanel && cageRecentPanel) void cageRecentPanel.update(true);
    void cageReadRecent();
}

function cageScheduleBadgeSync () {
    if (cageSyncActive) { cageSyncAgain = true; return; }
    if (cageSyncTimer !== undefined) clearTimeout(cageSyncTimer);
    cageSyncTimer = setTimeout(() => { cageSyncTimer = undefined; void cageSyncBadges(); }, 300);
}

async function cageSyncBadges () {
    if (cageSyncActive) { cageSyncAgain = true; return; }
    cageSyncActive = true;
    const epoch = cageSyncEpoch;
    try {
        await cageSyncArtistViews(epoch);
        if (epoch !== cageSyncEpoch) return;
        const grouped = new Map();
        for (const [slot, entry] of cageWatchedBadges) {
            if (!slot.isConnected) { cageWatchedBadges.delete(slot); continue; }
            const key = getCageProfileUrlKey(entry.url);
            if (!grouped.has(key)) grouped.set(key, { urls: new Set(), entries: [] });
            const group = grouped.get(key);
            cageUrlCandidates(entry.url).forEach(url => group.urls.add(url));
            group.entries.push(entry);
        }
        const jobs = [...grouped.entries()];
        for (let i = 0; i < jobs.length; i += 24) {
            const batch = jobs.slice(i, i + 24);
            const urls = [...new Set(batch.flatMap(([, group]) => [...group.urls]))];
            if (!urls.length) continue;
            const response = await requestCage({ urls });
            if (epoch !== cageSyncEpoch) return;
            const byUrl = response?.results?.by_url;
            if (!byUrl) break;
            for (const [key, group] of batch) {
                const hits = [...group.urls].map(url => byUrl[url]);
                if (!hits.every(cageValidResult)) continue;
                const result = {
                    artist_accounts: dedupeCageAccounts(hits.flatMap(hit => hit.artist_accounts)),
                    unsorted_accounts: dedupeCageAccounts(hits.flatMap(hit => hit.unsorted_accounts)),
                };
                if (cageHasMatch(result)) setCageCache(`url:${key}`, result);
                else clearCageCache(`url:${key}`);
                for (const entry of group.entries) entry.update(result);
                if (cageRecentPanel?.key === key) void cageRecentPanel.update(false, result);
            }
        }
    } catch (error) {
        console.debug("[Cage Helper] Could not refresh badges", error);
    } finally {
        cageSyncActive = false;
        if (cageSyncAgain) { cageSyncAgain = false; cageScheduleBadgeSync(); }
    }
}

async function cageReadRecent () {
    if (cageRecentUnsupported) return;
    if (cageRecentRead) return cageRecentRead;
    cageRecentRead = (async () => {
        try {
            const result = await requestCage({ endpoint: "/artist/recent", method: "GET" });
            if (!Array.isArray(result?.artists) || typeof result.revision !== "string") throw new Error("Invalid CAGE recents response");
            const changed = cageLibraryRevision !== undefined && cageLibraryRevision !== result.revision;
            cageLibraryRevision = result.revision;
            cageRecentArtists = result.artists.filter(item => typeof item?.id === "string" && typeof item?.name === "string").slice(0, 12);
            if (changed) { cageAcceptChange(); cageScheduleBadgeSync(); }
            if (cageRecentPanel) cageRecentPanel.update(changed);
        } catch (error) {
            cageRecentArtists = [];
            if (cageRecentPanel) void cageRecentPanel.update();
            if (/failed: 404\b/.test(error.message)) cageRecentUnsupported = true;
        }
    })();
    try { return await cageRecentRead; }
    finally { cageRecentRead = undefined; }
}

function cageStartSync () {
    if (cageSyncStarted) return;
    cageSyncStarted = true;
    if (typeof GM_addValueChangeListener === "function") {
        GM_addValueChangeListener(CAGE_SYNC_KEY, (_key, _previous, _next, remote) => {
            if (!remote) return;
            cageAcceptChange(_next?.patch);
            cageScheduleBadgeSync();
            void cageReadRecent();
        });
    }
    const refresh = () => {
        if (document.hidden) return;
        cageScheduleBadgeSync();
        void cageReadRecent();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    setInterval(() => {
        for (const slot of cageWatchedBadges.keys()) if (!slot.isConnected) cageWatchedBadges.delete(slot);
        for (const [node] of cageArtistViews) if (!node.isConnected) cageArtistViews.delete(node);
        for (const [key, time] of cageArtistFreshAt) if (Date.now() - time > 60000) cageArtistFreshAt.delete(key);
        if (document.hidden) return;
        cageScheduleBadgeSync();
        if (!cageRecentUnsupported) void cageReadRecent();
    }, 10000);
    void cageReadRecent();
}

const cageProfileSlots = new WeakMap();
const cageProfileActions = new Map();

async function renderCageProfile (element, profileUrl, options, fresh = false, supplied) {
    const profileKey = getCageProfileUrlKey(profileUrl);
    if (!profileKey || !element.isConnected || options.isCurrent?.() === false) return;
    cageStartSync();
    let slots = cageProfileSlots.get(element);
    if (!slots) cageProfileSlots.set(element, slots = new Map());
    const old = slots.get(profileKey);
    if (!fresh && old?.isConnected) return;
    const slot = document.createElement("span");
    slot.className = "ex-cage-profile-slot";
    if (old) cageWatchedBadges.delete(old);
    if (old?.isConnected) old.replaceWith(slot);
    else element.after(slot);
    slots.set(profileKey, slot);
    const anchor = document.createElement("span");
    slot.append(anchor);
    slot.setAttribute("aria-busy", "true");
    const result = supplied === undefined ? await findCageByUrl(profileUrl, fresh, options.noticeAnchor) : supplied;
    if (!slot.isConnected) return;
    slot.removeAttribute("aria-busy");
    function watch (initial) {
        cageWatchedBadges.set(slot, { url: profileUrl, update: next => {
            if (!slot.isConnected || cageProfileActions.has(profileKey) || cageRecentAttachments.has(profileKey)) return;
            const identities = result => JSON.stringify([
                [...new Set((result?.artist_accounts || []).map(a => a.artist))].sort(),
                (result?.unsorted_accounts || []).map(a => [a.site, a.uid, a.name, a.rip, a.exists, a.datefailed, a.softlink, a.hardlink]).sort(),
            ]);
            if (initial === null || identities(next) !== identities(initial)) {
                void renderCageProfile(element, profileUrl, options, true, next);
            }
        } });
    }
    watch(result);
    if (options.matchesOnly && !result?.artist_accounts?.length) return;
    if (cageHasMatch(result)) {
        await addCageMatches($(anchor), result, options, profileUrl, next => renderCageProfile(element, profileUrl, options, true, next));
        return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ex-cage-no-match-button";
    const tag = document.createElement("span");
    tag.className = "ex-cage-no-match";
    tag.append(button);
    slot.append(tag);

    function setState (state, message = "") {
        const offline = state === "offline";
        const busy = state === "busy";
        button.disabled = busy;
        button.textContent = offline ? "⚙" : busy && options.ruleName !== "CAGE page profile" ? "…" : "+";
        button.setAttribute("aria-label", offline ? "CAGE connection settings" : busy ? "Waiting for CAGE" : "Match and Download All");
        button.title = message || (offline ? "Cannot reach CAGE. Open connection settings." : busy ? "Waiting for CAGE…" : "Match and Download All (right-click for unsorted download)");
        button.dataset.cageState = state;
    }
    setState(result === null ? "offline" : "unmatched");
    if (result !== null) void loadCageCreationCategories().catch(() => {});

    async function runAction (route, creation) {
        if (button.dataset.cageState !== "unmatched") return;
        const existing = cageProfileActions.get(profileKey);
        setState("busy");
        const pending = existing || runCageProfileAction(profileUrl, route, creation, button);
        if (!existing) cageProfileActions.set(profileKey, pending);
        let outcome;
        try { outcome = await pending; }
        finally {
            if (cageProfileActions.get(profileKey) === pending) cageProfileActions.delete(profileKey);
        }
        if (!slot.isConnected) return;
        if (cageHasMatch(outcome.result)) {
            if (!existing) cageAnnounceMatch();
            await renderCageProfile(element, profileUrl, options, true, outcome.result);
        } else if (outcome.result === null) {
            setState("offline", outcome.message);
        } else {
            setState("unmatched", outcome.message);
        }
    }

    button.addEventListener("click", event => {
        if (!event.isTrusted) return;
        event.preventDefault();
        event.stopPropagation();
        if (button.dataset.cageState === "offline") showSettings(true);
        else if (button.dataset.cageState === "unmatched") {
            if (cageProfileActions.has(profileKey)) {
                void runAction("artist/search-create");
                return;
            }
            const creation = startCageMatchAndDownload(profileUrl, button);
            if (creation) void runAction("artist/search-create", creation);
        }
    });
    button.addEventListener("contextmenu", event => {
        if (!event.isTrusted || button.dataset.cageState !== "unmatched") return;
        event.preventDefault();
        event.stopPropagation();
        if (window.confirm("Download this account as Unsorted instead of matching the artist?")) {
            void runAction("account/add-unsorted");
        }
    });
}

function startCageMatchAndDownload (profileUrl, anchor) {
    const link = cageUrlCandidates(profileUrl)[0];
    if (!link) return null;
    if (cageRecentAttachments.has(getCageProfileUrlKey(link))) {
        showMessage("CAGE is already adding this account to a recent artist.", anchor);
        return null;
    }
    const host = CAGE_API_URL;
    const source = cageNoticeAnchor(anchor);
    const creation = requestCageAction("artist/search-create", { link, track_creation: true }, undefined, source);
    showCageCreationCategory(anchor, async category => {
        if (category === undefined) return;
        try {
            const started = await creation;
            if (!started?.creation_id || host !== CAGE_API_URL) {
                showMessage("CAGE could not apply the category. Check the desktop app.", source, "error");
                return;
            }
            await requestCageAction("artist/creation-category", { creation_id: started.creation_id, category }, undefined, source);
        } catch (error) {
            // The request notice already shows the error.
        }
    });
    return creation;
}

let cageCategoryCache;
let cageCategoryDialog;

function loadCageCreationCategories (anchor) {
    const host = CAGE_API_URL;
    if (cageCategoryCache?.host === host && Date.now() < cageCategoryCache.until) {
        return cageCategoryCache.promise;
    }
    const entry = { host, until: Infinity };
    cageCategoryCache = entry;
    entry.promise = requestCage({ endpoint: "/categories", method: "GET" }, anchor, anchor ? "Load artist categories" : undefined).then(result => {
        entry.until = Date.now() + 30_000;
        return result;
    }).catch(error => {
        if (cageCategoryCache === entry) cageCategoryCache = undefined;
        throw error;
    });
    return entry.promise;
}

function showCageCreationCategory (anchor, onChoose) {
    cageCategoryDialog?.close();
    const host = CAGE_API_URL;
    const menu = document.createElement("div");
    menu.className = "ex-cage-creation-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Choose an artist category in CAGE");
    menu.tabIndex = -1;
    menu.style.cssText = "position:fixed;z-index:2147483647;box-sizing:border-box;width:min(250px,calc(100vw - 12px));max-height:min(55vh,360px);overflow:auto;padding:4px;border:1px solid #7a8490;border-radius:7px;background:Canvas;color:CanvasText;box-shadow:0 4px 16px #0005;font:14px system-ui;text-align:start;";
    const status = document.createElement("div");
    status.setAttribute("role", "status");
    status.style.padding = "7px 9px";
    status.textContent = "Loading CAGE categories…";
    menu.append(status);
    document.body.append(menu);
    anchor.setAttribute("aria-expanded", "true");
    const events = new AbortController();
    const listener = { capture: true, signal: events.signal };
    const options = [];
    let open = true;
    let pagePoint;
    let above;
    function position () {
        if (anchor.isConnected || !pagePoint) {
            const rect = anchor.getBoundingClientRect();
            pagePoint = { x: rect.left + window.scrollX, top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY };
        }
        const x = pagePoint.x - window.scrollX;
        const top = pagePoint.top - window.scrollY;
        const bottom = pagePoint.bottom - window.scrollY;
        if (above === undefined) above = window.innerHeight - bottom < Math.min(260, window.innerHeight * .55) && top > window.innerHeight - bottom;
        menu.style.left = `${Math.max(6, Math.min(x, window.innerWidth - menu.offsetWidth - 6))}px`;
        menu.style.top = `${above ? top - menu.offsetHeight - 3 : bottom + 3}px`;
    }
    function close (restoreFocus = false) {
        if (!open) return;
        open = false;
        events.abort();
        menu.remove();
        anchor.setAttribute("aria-expanded", "false");
        if (cageCategoryDialog?.close === close) cageCategoryDialog = undefined;
        if (restoreFocus && anchor.isConnected && !anchor.disabled) anchor.focus({ preventScroll: true });
    }
    cageCategoryDialog = { close };
    function addOption (label, category) {
        const option = document.createElement("button");
        option.type = "button";
        option.setAttribute("role", "menuitem");
        option.textContent = label;
        option.style.cssText = "display:block;box-sizing:border-box;width:100%;border:0;border-radius:4px;padding:7px 9px;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer;overflow-wrap:anywhere;";
        option.addEventListener("pointerenter", () => { option.style.background = "Highlight"; option.style.color = "HighlightText"; });
        option.addEventListener("pointerleave", () => { option.style.background = "transparent"; option.style.color = "inherit"; });
        option.addEventListener("click", event => {
            if (!event.isTrusted || !open) return;
            event.preventDefault();
            event.stopPropagation();
            close();
            if (host === CAGE_API_URL) void onChoose(category);
        });
        options.push(option);
        menu.append(option);
    }
    const outside = event => { if (!event.composedPath().includes(menu)) close(); };
    document.addEventListener("pointerdown", outside, listener);
    document.addEventListener("click", outside, listener);
    document.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close(true);
    }, listener);
    menu.addEventListener("keydown", event => {
        if (event.key === "Tab") { close(); return; }
        if (!options.length || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const current = options.indexOf(document.activeElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1
            : event.key === "ArrowDown" ? (current + 1) % options.length
                : current <= 0 ? options.length - 1 : current - 1;
        options[next].focus();
    });
    window.addEventListener("scroll", position, listener);
    window.addEventListener("resize", position, listener);
    position();
    menu.focus({ preventScroll: true });
    void loadCageCreationCategories(menu).then(result => {
        if (!open || host !== CAGE_API_URL) return;
        if (result?.live_creation_category !== true) {
            status.textContent = "Update the CAGE desktop script to choose a category. Creation continues with the default.";
        } else {
            status.remove();
            addOption("No category", null);
            const categories = [...new Set((Array.isArray(result.categories) ? result.categories : [])
                .filter(name => typeof name === "string" && name.trim() && name !== "None"))];
            categories.forEach(name => addOption(name, name));
        }
        position();
    }).catch(() => {
        if (!open) return;
        status.textContent = "Could not load categories. Creation continues with the default.";
        position();
    });
}

async function runCageProfileAction (profileUrl, route, creation, anchor) {
    const source = cageNoticeAnchor(anchor);
    const link = cageUrlCandidates(profileUrl)[0];
    if (!link) return { result: null };
    // Check current state again before creating anything from a stale badge.
    const before = creation ? undefined : await findCageByUrl(profileUrl, true);
    if (!creation && (before === null || cageHasMatch(before))) return { result: before };
    let acknowledged = false;
    try {
        const response = await (creation || requestCageAction(route, { link }, undefined, source));
        acknowledged = response?.ok === true;
    } catch (error) {
        console.warn("[Cage Helper] CAGE did not confirm the action", error);
    }
    // Never retry the write: a timeout does not mean CAGE did not receive it.
    let result = before;
    for (const delay of acknowledged ? [2000, 3000, 5000, 7000, 10000] : [1500]) {
        await new Promise(resolve => setTimeout(resolve, delay));
        result = await findCageByUrl(profileUrl, true);
        if (route === "artist/search-create" ? result?.artist_accounts?.length : cageHasMatch(result)) return { result };
        if (result === null) break;
    }
    const message = result === null ? "CAGE is unreachable. Open connection settings."
        : acknowledged ? "Request sent to CAGE. No match visible yet; check CAGE before trying again."
        : "CAGE did not confirm the request. Check CAGE before trying again.";
    if (acknowledged) showMessage(message, source, result === null ? "error" : "info");
    return { result, message };
}

/**
 * Translate an artist on the given element using the url to their profile
 * @param {HTMLElement} element The element to attach the translations
 * @param {string} profileUrl The artist's urls to translate
 * @param {TranslationOptionsFull} options Translation options
 */
async function translateArtistByURL (element, profileUrl, options) {
    if (profileUrl) await renderCageProfile(element, profileUrl, options);
}
/**
 * Translate an artist on the given element using the their name
 * @param {HTMLElement} element The element to attach the translations
 * @param {string} artistName The artist name
 * @param {TranslationOptionsFull} options Translation options
 */
async function translateArtistByName (element, artistName, options) {
    if (!artistName) return;

    const results = await findCageByName(artistName);
    if (results === null && element.isConnected) {
        if (!element.nextElementSibling?.matches(".ex-cage-name-offline")) {
            const settingsButton = document.createElement("button");
            settingsButton.type = "button";
            settingsButton.className = "ex-cage-no-match-button ex-cage-name-offline";
            settingsButton.dataset.cageState = "offline";
            settingsButton.textContent = "⚙";
            settingsButton.title = "Cannot reach CAGE. Open connection settings.";
            settingsButton.setAttribute("aria-label", "CAGE connection settings");
            settingsButton.addEventListener("click", event => {
                if (!event.isTrusted) return;
                event.preventDefault();
                event.stopPropagation();
                showSettings(true);
            });
            element.after(settingsButton);
        }
        return;
    }
    if (element.nextElementSibling?.matches(".ex-cage-name-offline")) element.nextElementSibling.remove();
    const artists = results?.artists ?? [];
    if (artists.length === 0) {
        debuglog(`No CAGE artist "${artistName}", rule "${options.ruleName}"`);
        return;
    }
    for (const artist of artists) {
        await addCageMatches($(element), {
            artist_accounts: artist.accounts || [],
            unsorted_accounts: [],
        }, options);
    }
}

/** @type {(css:string) => CSSStyleSheet} */
const makeStyleSheetMemoized = _.memoize((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    return sheet;
});

/**
 * Universal method to add a content as Shadow DOM
 * @param {JQuery} $target Container for the Shadow DOM
 * @param {JQuery} $content The Shadow DOM content
 * @param {string} css The Shadow DOM CSS
 */
function attachShadow ($target, $content, css) {
    // Return if the target already have shadow
    if ($target.prop("shadowRoot")) return;

    if (_.isFunction(document.body.attachShadow)) {
        const shadowRoot = $target.get(0).attachShadow({ mode: "open" });
        $(shadowRoot).append($content);
        if ("adoptedStyleSheets" in shadowRoot) {
            try {
                shadowRoot.adoptedStyleSheets = [makeStyleSheetMemoized(css)];
                return;
            } catch { /* empty */ }
        }
        GM_addElement(/** @type {any} */(shadowRoot), "style", { textContent: css });
    } else {
        $target.empty().append($content, `<style>${css}</style>`);
    }
}

/**
 * Get a color similar to the background under the element and theme type
 * @param {JQuery} $element The target element
 * @returns {{ theme:"dark"|"light", adjustedColor:string}}
 */
function chooseBackgroundColorScheme ($element) {
    const TRANSPARENT_COLOR = "rgba(0, 0, 0, 0)";
    // Halfway between white/black in the RGB scheme
    const MIDDLE_LUMINOSITY = 128;

    // Get background colors of all parent elements with a nontransparent background color
    const backgroundColors = _.compact($element.parents().addBack()
        .get()
        .map((el) => $(el).css("background-color"))
        .filter((color) => color !== TRANSPARENT_COLOR)
        .reverse()
        .map((color) => color.match(/\d+(\.\d+)?/g)));
    // Calculate summary color and get RGB channels
    let colorChannels = backgroundColors.shift()?.map(Number) ?? [255, 255, 255];
    for (const channels of backgroundColors) {
        // If there is no transparency
        if (colorChannels[3] === 1) break;
        const [r1, g1, b1, al1 = 1] = colorChannels;
        const [r2, g2, b2, al2 = 1] = channels.map(Number);
        colorChannels = [
            r1 * al1 * (1 - al2) + r2 * al2,
            g1 * al1 * (1 - al2) + g2 * al2,
            b1 * al1 * (1 - al2) + b2 * al2,
            al1 * (1 - al2) + al2,
        ];
    }
    // Drop alpha channel
    colorChannels.length = 3;
    const medianLuminosity = (Math.max(...colorChannels) + Math.min(...colorChannels)) / 2;
    const adjustedChannels = colorChannels.map((color) => {
        const colorScale = (color - MIDDLE_LUMINOSITY) / MIDDLE_LUMINOSITY; // To range [-1..+1]
        return Math.round(
            (Math.abs(colorScale) ** 0.7)            // "Move" value away from 0 which equal to 128
            * Math.sign(colorScale)                  // Get original sign back
            * MIDDLE_LUMINOSITY + MIDDLE_LUMINOSITY, // Get back to the RGB range [0..255]
        );
    });
    const adjustedColor = `rgb(${adjustedChannels.join(", ")})`;
    const theme = (medianLuminosity < MIDDLE_LUMINOSITY ? "dark" : "light");
    return {
        theme,
        adjustedColor,
    };
}

function showSettings (focusConnection = false) {
    const existing = document.querySelector("#ex-cage-ui-settings");
    if (existing) {
        existing.shadowRoot?.querySelector('[name="cage_api_url"]')?.focus();
        return;
    }
    /**
     * Generate input for a setting
     * @param {typeof SETTINGS_SCHEMA[number]} setting
     */
    function settingToInput (setting) {
        const value = SETTINGS.get(setting.name);
        switch (setting.type) {
            case "number":
                return noIndents/* HTML */`
                    <input type="number"
                           min="0"
                           value="${value}"
                           name="${setting.name}"
                    />
                `;
            case "list": {
                const options = Object
                    .entries(setting.values)
                    .map(([val, descr]) => noIndents/* HTML */`
                        <option value="${val}" ${val === value ? "selected" : ""}>
                            ${descr}
                        </option>
                    `)
                    .join("");

                return noIndents/* HTML */`
                    <select name="${setting.name}">
                        ${options}
                    </select>
                `;
            }
            case "text": {
                const commonValues = setting.name === "cage_api_url"
                    ? [setting.defValue, "http://localhost:8094"]
                    : [];
                const optionsHtml = commonValues
                    .filter((val, index, arr) => arr.indexOf(val) === index)
                    .map((val) => `<option value="${_.escape(val)}"></option>`)
                    .join("");
                return noIndents/* HTML */`
                    <input type="text"
                           value="${_.escape(String(value))}"
                           name="${setting.name}"
                           list="${setting.name}-options"
                           placeholder="${_.escape(String(setting.defValue))}"
                    />
                    ${optionsHtml ? `<datalist id="${setting.name}-options">${optionsHtml}</datalist>` : ""}
                `;
            }
            case "boolean":
                return noIndents/* HTML */`
                    <input type="checkbox"
                           ${value ? "checked" : ""}
                           name="${setting.name}"
                    />
                `;
            default:
                // @ts-expect-error - here `type` is `never`
                console.error(`[Cage Helper]: Unsupported type ${setting.type}`);
                return "";
        }
    }

    const $shadowContainer = $("<div id=ex-cage-ui-settings>").appendTo("body");

    function closeSettings () {
        $shadowContainer.remove();
        $(document).off("keydown", closeSettingsOnEscape);
    }

    /** @param {JQuery.Event} ev */
    function closeSettingsOnEscape (ev) {
        if (ev.key === "Escape" && !ev.altKey && !ev.ctrlKey && !ev.shiftKey) {
            closeSettings();
            return false;
        }
        return true;
    }

    const styles = /* CSS */`
        #ui-settings {
            width: 100vw;
            height: 100vh;
            background: rgba(0,0,0,0.25);
            display: flex;
            align-items: center;
            justify-content: center;
            position: relative;
            z-index: 3100000;
        }
        #ui-settings.tip-dark {
            background: rgba(0,0,0,0.75);
        }
        .container {
            font-family: Verdana, Helvetica, sans-serif;
            padding: 20px;
            display: grid;
            grid-template-columns: 300px 1fr;
            grid-gap: 10px;
            font-size: 12px;
        }
        .tip-light .container {
            background-color: #fff;
            color: #222;
        }
        .tip-dark .container {
            background-color: #222;
            color: #fff;
        }
        .container div:nth-of-type(even) {
            display: flex;
            flex-direction: column-reverse;
        }
        .container h2 {
            grid-column: span 2;
            margin: auto;
        }
        input[type="button"] {
            margin: 0 5px;
        }
    `;
    const $settings = $(noIndents/* HTML */`
        <div id="ui-settings">
            <div class="container">
                <h2>The Cage Helper settings</h2>
                ${SETTINGS_SCHEMA
                    .map((setting) => noIndents/* HTML */`
                        <div>${setting.descr}:</div>
                        <div>${settingToInput(setting)}</div>
                    `)
                    .join("")
                }
                <h2>
                    <input class="cancel" type="button" value="Cancel" />
                    <input class="refresh-page"
                           type="button"
                           value="Refresh page to apply changes"
                           disabled />
                </h2>
            </div>
        </div>
    `);

    $settings.click((ev) => {
        if ($(ev.target).is("#ui-settings")) closeSettings();
    });
    $settings.find("input[type='text'], input[type='number'], input[type='checkbox'], select").change((ev) => (
        $settings.find(".refresh-page").removeAttr("disabled")
    ));
    $settings.find(".refresh-page").click((ev) => {
        const apiInput = $settings.find('[name="cage_api_url"]')[0];
        const api = cageHttpUrl(apiInput.value);
        if (!api || api.search || api.hash) {
            apiInput.setCustomValidity("Enter an HTTP or HTTPS base URL, without a query or fragment.");
            apiInput.reportValidity();
            apiInput.addEventListener("input", () => apiInput.setCustomValidity(""), { once: true });
            return;
        }
        $settings.find("input[type='text'], input[type='number'], input[type='checkbox'], select").each((i, el) => {
            const $input = $(el);
            let value = null;
            if ($input.is("select")) {
                value = $input.val();
            } else if (/** @type {string} */($input.prop("type")) === "number") {
                value = Number($input.val());
            } else if (/** @type {string} */($input.prop("type")) === "checkbox") {
                value = $input.prop("checked");
            } else if (/** @type {string} */($input.prop("type")) === "text") {
                value = String($input.val() || "").trim();
            } else {
                return;
            }
            SETTINGS.set($input.prop("name"), value);
        });
        closeSettings();
        window.location.reload();
    });
    $settings.find(".cancel").click(closeSettings);
    $(document).keydown(closeSettingsOnEscape);

    const { theme } = chooseBackgroundColorScheme($("body"));
    $settings.addClass(`tip-${theme}`);

    attachShadow($shadowContainer, $settings, styles);
    if (focusConnection === true) $settings.find('[name="cage_api_url"]')[0]?.focus();
}

const cageNotices = new Set();
const cageNoticeAnchors = new WeakMap();
const cageNoticeLatest = new WeakMap();
function cageNoticeAnchor(anchor, fallback = null) {
    return { anchor, fallback, rect: anchor?.getBoundingClientRect?.() };
}
function showMessage (msg, source, state = "info", duration = 2700) {
    if (!msg || !document.body) return () => {};
    const spot = source && Object.hasOwn(source, "rect") ? source : cageNoticeAnchor(source);
    const previous = spot.anchor && cageNoticeAnchors.get(spot.anchor);
    previous?.remove();
    const token = {};
    if (spot.anchor) cageNoticeLatest.set(spot.anchor, token);
    while (cageNotices.size >= 4) cageNotices.values().next().value.remove();
    const el = document.createElement("div");
    el.className = "ex-cage-notice";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.append(el);
    let timer, cleanup, removed = false;
    const position = () => {
        const anchor = spot.anchor?.isConnected && spot.anchor.getClientRects().length ? spot.anchor : spot.fallback?.isConnected && spot.fallback.getClientRects().length ? spot.fallback : null;
        const rect = anchor?.getBoundingClientRect() || spot.rect;
        const x = rect?.left ?? innerWidth - el.offsetWidth - 16;
        const below = (rect?.bottom ?? innerHeight - el.offsetHeight - 24) + 7;
        const y = below + el.offsetHeight <= innerHeight - 8 ? below : (rect?.top ?? innerHeight - 12) - el.offsetHeight - 7;
        el.style.left = `${Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8))}px`;
        el.style.top = `${Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8))}px`;
    };
    const notice = { remove() {
        if (removed) return;
        removed = true;
        clearTimeout(timer); clearTimeout(cleanup);
        window.removeEventListener("scroll", position, true);
        window.removeEventListener("resize", position);
        el.remove(); cageNotices.delete(notice);
        if (spot.anchor && cageNoticeAnchors.get(spot.anchor) === notice) cageNoticeAnchors.delete(spot.anchor);
    } };
    if (spot.anchor) cageNoticeAnchors.set(spot.anchor, notice);
    cageNotices.add(notice);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    function update(text, kind = "info", ms = 2700) {
        if (removed) {
            if (!spot.anchor || cageNoticeLatest.get(spot.anchor) === token) showMessage(text, spot, kind, ms);
            return;
        }
        clearTimeout(timer); clearTimeout(cleanup);
        el.dataset.kind = kind;
        el.classList.remove("is-fading");
        el.textContent = text;
        position();
        timer = setTimeout(() => {
            el.classList.add("is-fading");
            cleanup = setTimeout(notice.remove, 220);
        }, ms);
    }
    update(msg, state, duration);
    return update;
}

/**
 * Light/dark theme switching:
 * artstation - dark only
 * bcy - light only?
 * deviantart - body.theme-dark/theme-light
 * hentai-foundry - dark only?
 * nico seiga - light only
 * nijie - css file, full reload
 * pawoo - body.theme-default/?
 * pixiv - html[data-theme=default/dark]
 * tinami - light only?
 * twitter, tweetdeck - body[style] + body[data-nightmode=true/false]
 * saucenao - dark only
 * @param {HTMLElement} elem The element that contains theme info
 * @param {string} attr The attribute name with the theme info
 * @param {(el:HTMLElement) => string} themeExtractor Theme getter
 */
function watchSiteTheme (elem, attr, themeExtractor) {
    /** @type {string} */
    let theme;
    function updateTheme () {
        const newTheme = themeExtractor(elem);
        if (newTheme === theme) return;
        theme = newTheme;
        $(":root").removeClass("cage-helper-theme-dark cage-helper-theme-light cage-helper-theme-auto")
            .addClass(`tpt-${theme}`);
        debuglog(`theme changed to ${theme}`);
    }

    // eslint-disable-next-line unicorn/no-array-for-each
    new MutationObserver((mutations) => mutations.forEach(updateTheme))
        .observe(elem, {
            attributeFilter: [attr],
        });
    updateTheme();
}

/** @type {Array<[Query, (el: Node) => void]>} */
const mutationObserverQueries = [];

/**
 * @typedef {object} TranslationOptions
 * @prop {"tag" | "artist" | "artistByName"} mode Method of translating
 * @prop {string} ruleName Just a name of rule for translations
 * @prop {boolean} [asyncMode] Watch for new entries to translate, by default - no
 * @prop {string | null} [requiredAttributes] Required attributes on the element
 * @prop {string | ((el:HTMLElement) => boolean) | null} [predicate]
 *  Checks whether the element is translatable
 * @prop {(el:HTMLElement) => string | string[] | null} [toProfileUrl]
 *  Extracts the link to the profile from the element, by default - `href` from closest `<a>`
 * @prop {(el:HTMLElement) => string | null} [toTagName]
 *  Extracts the tag name from the element, by default - the element's text
 * @prop {TagPosition} [tagPosition]
 *  Methods for inserting and retrieving the tag element relatively to the
 *  matched element, by default it's `afterend`
 * @prop {string} [classes] Extra classes to add to the tag element
 * @prop {string} [css] General piece of CSS related to this rule
 * @prop {(($el:JQuery, options: Required<TranslationOptions>) => void) | null} [onadded]
 *  Handler for the added tag elements
 */
/** @typedef {Required<TranslationOptions>} TranslationOptionsFull */

/**
 * Add translations to the matched elements
 * @template {TranslationOptions["mode"]} T
 * @param {T} mode Method of translating the element
 * @param {string|HTMLElement} selector Simple selector of the translated element.
 *  Max example: `div.class#id[attr][attr2=val], *[attr3~="part"][attr4='val']`
 * @param {T extends "artist"
 *  ? Omit<TranslationOptions, "mode"|"toTagName">
 *  : Omit<TranslationOptions, "mode"|"toProfileUrl">
 * } [options] Extra options for translating
 */
function findAndTranslate (mode, selector, options) {
    if (mode === "tag") return; // Tag translation belongs to the separate userscript.
    /** @type {TranslationOptionsFull} */
    const fullOptions = {
        asyncMode: false,
        requiredAttributes: null,
        predicate: null,
        toProfileUrl: /** @type {(el:HTMLElement)=>any} */((el) => $(el).closest("a").prop("href")),
        toTagName: (el) => el.textContent,
        tagPosition: TAG_POSITIONS.afterend,
        classes: "",
        css: "",
        onadded: null,
        ruleName: "<not provided>",
        mode,
        ...options,
    };

    const canTranslate = (typeof fullOptions.predicate === "string")
        ? (/** @type {HTMLElement} */el) => el.matches(/** @type {string} */(fullOptions.predicate))
        : fullOptions.predicate ?? (() => true);

    const { translate, getData } = {
        artist: {
            translate: translateArtistByURL,
            getData: fullOptions.toProfileUrl,
        },
        artistByName: {
            translate: translateArtistByName,
            getData: fullOptions.toTagName,
        },
    }[mode];

    /** @param {Node} elem */
    const tryToTranslate = (elem) => {
        if (!(elem instanceof HTMLElement)) return;
        if (!canTranslate(elem)) return;
        const data = getData(elem);
        if (Array.isArray(data)) {
            // eslint-disable-next-line unicorn/no-array-for-each
            data.forEach((item) => translate(elem, item, fullOptions));
        } else if (data) {
            translate(elem, data, fullOptions);
        }
    };

    if (fullOptions.css) GM_addStyle(fullOptions.css);

    $(selector).each((i, elem) => tryToTranslate(elem));

    if (!fullOptions.asyncMode) return;

    /** @type {Query} */
    const query = { element: /** @type {string} */(selector) };
    if (fullOptions.requiredAttributes) query.elementAttributes = fullOptions.requiredAttributes;
    mutationObserverQueries.push([query, tryToTranslate]);
}

/**
 * Share MutationSummary (and the underling MutationObserver) between all the queries (rules)
 */
// eslint-disable-next-line sonarjs/cognitive-complexity
function startFindAndTranslate () {
    if (mutationObserverQueries.length === 0) return;
    new MutationSummary({
        rootNode: document.body,
        queries: mutationObserverQueries.map((arr) => arr[0]),
        callback: (summaries) => {
            // eslint-disable-next-line unicorn/no-for-loop
            for (let i = 0; i < summaries.length; i++) {
                const translate = mutationObserverQueries[i][1];
                const summary = summaries[i];
                for (const elem of summary.added) translate(elem);

                if (summary.attributeChanged) {
                    for (const elements of Object.values(summary.attributeChanged)) {
                        for (const elem of elements) translate(elem);
                    }
                }
            }
        },
    });
}

/**
 * Delete the tag element when the target element will change url (`href`)
 * @param {JQuery} $tag The tag to remove
 * @param {TranslationOptionsFull} options Translation options
 */
function deleteOnUrlChange ($tag, options) {
    const $container = options.tagPosition.getTagContainer($tag);
    const watcher = new MutationObserver((mutations) => {
        if (mutations.some((mutation) => mutation.attributeName === "href")) {
            $tag.remove();
            watcher.disconnect();
        }
    });
    watcher.observe($container[0], { attributes: true });
}

/**
 * When the tag is inside another <a>, prevents soft navigation by the outer link
 * @param {JQuery} $el
 */
const preventSiteNavigation = ($el) => $el.click((ev) => ev.stopPropagation());

/**
 * Find and get link in child elements
 * @param {HTMLElement} el The parent element
 * @returns {string}
 */
function linkInChildren (el) {
    return $(el).find("a").prop("href");
}

/* https://twitter.com/search?q=%23ガルパン版深夜のお絵描き60分一本勝負 */
/* #艦これ版深夜のお絵描き60分一本勝負 search query for TweetDeck */
const COMMON_HASHTAG_REGEXPS = [
    /生誕祭\d*$/,
    /誕生祭\d*$/,
    /版もうひとつの深夜の真剣お絵描き60分一本勝負(?:_\d+$|$)/,
    /版深夜の真剣お絵描き60分一本勝負(?:_\d+$|$)/,
    /深夜の真剣お絵描き60分一本勝負(?:_\d+$|$)/,
    /版深夜のお絵描き60分一本勝負(?:_\d+$|$)/,
    /版真剣お絵描き60分一本勝負(?:_\d+$|$)/,
    /版真剣お絵描き60分一本勝(?:_\d+$|$)/,
    /版お絵描き60分一本勝負(?:_\d+$|$)/,
];
/**
 * Get tag name without common prefixes or suffixes
 * @param {HTMLElement} el The target element
 */
const getNormalizedHashtagName = (el) => {
    const tagName = el.textContent;
    // eslint-disable-next-line no-restricted-syntax
    for (const regexp of COMMON_HASHTAG_REGEXPS) {
        const normalizedTagName = tagName?.replace(regexp, "") ?? null;
        if (normalizedTagName !== tagName) {
            if (normalizedTagName !== "") {
                return normalizedTagName;
            }
            break;
        }
    }
    return tagName;
};

/**
 * Normalize profile url for soc.net. like Mastodon or Misskey
 * @param {HTMLElement} el The target element
 */
const getNormalizedDecentralizedSocNetUrl = (el) => {
    const fullName = el.textContent?.trim() ?? "";

    // eslint-disable-next-line max-len
    const [, name, host = window.location.host] = matchMemoized(fullName, /^@(\w+)(?:@([\w.-]+))?$/) || [];

    return name ? `https://${host}/@${name}` : null;
};

function initializePixiv () {
    watchSiteTheme(document.documentElement, "data-theme", (html) => {
        switch (html.dataset.theme) {
            case "dark": return "dark";
            case "default": return "light";
            default: return "auto";
        }
    });

    // To remove something like `50000users入り`, e.g. here https://www.pixiv.net/en/artworks/68318104
    /** @param {HTMLElement} el */
    const getNormalizedTagName = (el) => el.textContent?.replace(/\d+users入り$/, "") ?? null;

    // https://dic.pixiv.net/a/東方

    // Tags on work pages: https://www.pixiv.net/en/artworks/66475847

    // Main tag on search pages: https://www.pixiv.net/en/tags/%E6%9D%B1%E6%96%B9project/artworks

    // Tags in box:
    // Search page: https://www.pixiv.net/en/tags/%E6%9D%B1%E6%96%B9project/artworks
    // The index page: https://www.pixiv.net/ https://www.pixiv.net/en/
    // Artist profile: https://www.pixiv.net/en/users/104471/illustrations

    // Popular tags on the index page: https://www.pixiv.net/ https://www.pixiv.net/en/

    // Ranking of artists on the index page: https://www.pixiv.net/ https://www.pixiv.net/en/
    findAndTranslate("artist", "a", {
        // eslint-disable-next-line max-len
        predicate: "[data-ga4-label=ranking_link]+div>div>div:first-child>div:last-child>div>a:last-child",
        requiredAttributes: "href",
        tagPosition: TAG_POSITIONS.afterend,
        asyncMode: true,
        classes: "inline pointer-events-auto",
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='ranking artist of day'] {
                text-shadow: 0 0 3px #000;
            }
        `,
        ruleName: "ranking artist of day",
        onadded: deleteOnUrlChange,
    });

    // Illust author aside https://www.pixiv.net/en/artworks/66475847
    // Illust author below https://www.pixiv.net/en/artworks/66475847
    findAndTranslate("artist", "a", {
        predicate: "main+aside>section>h2>div>div>a, main>section h2>div>div>a",
        requiredAttributes: "href",
        tagPosition: {
            insertTag: ($container, $elem) => $container.closest("h2").prepend($elem),
            findTag: ($container) => $container.closest("h2").find(TAG_SELECTOR),
            getTagContainer: ($elem) => $elem.parent().find("div>div>a"),
        },
        asyncMode: true,
        onadded: deleteOnUrlChange,
        css: /* CSS */`
            /* Locate artist tag without triggering native tooltip */
            main>section h2:not(#id),
            main+aside>section>h2:not(#id) {
                display: flex;
                flex-direction: column-reverse;
                align-items: flex-start;
            }
            main>section h2>.ex-cage-ui-artist-tag+:not(.ex-cage-ui-artist-tag),
            main+aside>section>h2>.ex-cage-ui-artist-tag+:not(.ex-cage-ui-artist-tag) {
                pointer-events: none;
            }
            main>section h2>.ex-cage-ui-artist-tag+div>a,
            main>section h2>.ex-cage-ui-artist-tag+div>div>*,
            main+aside>section>h2>.ex-cage-ui-artist-tag+div>div>*,
            main+aside>section>h2>.ex-cage-ui-artist-tag+div>a {
                pointer-events: all;
            }
            main>section h2>.ex-cage-ui-artist-tag+div>::after,
            main+aside>section>h2>.ex-cage-ui-artist-tag+div>::after {
                content: "";
                height: 18px;
            }
            main>section h2>.ex-cage-ui-artist-tag+.ex-cage-ui-artist-tag+div>::after,
            main+aside>section>h2>.ex-cage-ui-artist-tag+.ex-cage-ui-artist-tag+div>::after {
                height: 30px;
            }
            main>section h2 .ex-cage-ui-artist-tag,
            main+aside>section>h2 .ex-cage-ui-artist-tag {
                margin-left: 50px;
                height: 0;
                position: relative;
                top: -24px;
            }
            main>section h2 .ex-cage-ui-artist-tag + .ex-cage-ui-artist-tag,
            main+aside>section>h2 .ex-cage-ui-artist-tag + .ex-cage-ui-artist-tag {
                top: -38px;
            }
            main section h2+button {
                margin-left: 8px;
            }
        `,
        ruleName: "illust artist",
    });

    // Related work's artists https://www.pixiv.net/en/artworks/66475847
    // New search pages: https://www.pixiv.net/en/tags/%E6%9D%B1%E6%96%B9project/artworks
    // Bookmarks: https://www.pixiv.net/en/users/29310/bookmarks/artworks
    // Thumbs on the index page: https://www.pixiv.net/ https://www.pixiv.net/en/
    // Posts of followed artists: https://www.pixiv.net/bookmark_new_illust.php
    findAndTranslate("artist", "a", {
        // eslint-disable-next-line max-len
        predicate: "section :is(ul>*>div,ul>*>div>div)>div:last-child>div[aria-haspopup]>a:last-child",
        tagPosition: TAG_POSITIONS.afterParent,
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='artist below illust thumb'] {
                margin-left: 6px;
                max-width: 100%;
                overflow: hidden;
                text-overflow: ellipsis;
                /* Fix artist tag overflowing */
                ul>*>div>div:last-child:has(>&) {
                    flex-direction: column;
                    align-items: flex-start;
                }
            }
        `,
        ruleName: "artist below illust thumb",
    });

    // Artist profile pages: https://www.pixiv.net/en/users/29310, https://www.pixiv.net/en/users/104471/illustrations
    const normalizePageUrl = () => `https://www.pixiv.net/en/users/${safeMatchMemoized(window.location.pathname, /\d+/)}`;
    findAndTranslate("artist", "h1", {
        predicate: (el) => !!safeMatchMemoized(window.location.pathname, /^(\/en)?\/users\/\d+/),
        toProfileUrl: normalizePageUrl,
        asyncMode: true,
        css: /* CSS */`
            /**
             * Locate the artist tag between the artist name and
             * followers count because there can be "premium" and
             * "accepting requests" labels to the right of the artist name
             */
            #__next div:has(> h1 + .ex-cage-ui-artist-tag):not(:has(p)) {
                display: grid;
                grid-gap: 4px;
                grid-auto-rows: 16px;
                grid-template-columns: auto auto 1fr;
                justify-items: start;
                .ex-cage-ui-artist-tag {
                    grid-row-start: 2;
                }
            }
            form div:has(> h1 + .ex-cage-ui-artist-tag) {
                flex-direction: column;
                h1 {
                    display: contents;
                    > :last-child {
                        order: 1
                    }
                }
                .ex-cage-ui-artist-tag {
                    translate: 0 -10px;
                }
                button {
                    order: -1;
                    align-self: flex-end;
                }
            }
        `,
        ruleName: "artist profile",
    });

    // Deleted artist profile: https://www.pixiv.net/en/users/1843825
    // findAndTranslate("artist", "h1", {
    //     predicate: "#root>div>div>div>h1",
    //     asyncMode: true,
    //     // Trigger only on profile page
    //     toProfileUrl: () => (safeMatchMemoized(window.location.pathname, /^\/(en\/)?users/)
    //         ? normalizePageUrl()
    //         : ""),
    //     tagPosition: TAG_POSITIONS.beforebegin,
    //     ruleName: "deleted artist profile",
    // });

    // Ranking pages: https://www.pixiv.net/ranking.php?mode=original
    findAndTranslate("artist", "a.user-container.ui-profile-popup", {
        asyncMode: true,
        ruleName: "ranking artist",
    });

    // Artist info modern popup
    findAndTranslate("artist", "a[class][data-gtm-value]", {
        predicate: "div[open] a+a",
        asyncMode: true,
        ruleName: "artist info modern popup",
    });

    // Artist info old popup
    findAndTranslate("artist", "a.user-name", {
        classes: "inline",
        asyncMode: true,
        ruleName: "artist info old popup",
    });

    // Section of recommended artists on the index page:
    // https://www.pixiv.net/ https://www.pixiv.net/en/
    findAndTranslate("artist", "a", {
        predicate: "[data-ga4-label=home_recommend]>div>div>div>[aria-haspopup]>div>a+div>a",
        tagPosition: TAG_POSITIONS.afterend,
        asyncMode: true,
        ruleName: "recommended artist",
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename="recommended artist"] {
                line-height: 0;
            }
        `,
    });

    // Sidebar of recommended artists on the index page:
    // https://www.pixiv.net/ https://www.pixiv.net/en/
    findAndTranslate("artist", "a", {
        predicate: "section>div>div>.sticky [aria-haspopup]>a:first-child+div>a",
        tagPosition: TAG_POSITIONS.afterend,
        asyncMode: true,
        ruleName: "recommended artist sidebar",
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename="recommended artist sidebar"] {
                line-height: 0;
            }
        `,
    });

    // Winners of a contest
    // https://www.pixiv.net/contest/touhoulostword
    findAndTranslate("artist", ".user-info>a>span.user-name", {
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "contest winner",
    });

    // Participants of a contest
    // https://www.pixiv.net/contest/touhoulostword
    findAndTranslate("artist", "a", {
        predicate: "._user-icon-container>a",
        tagPosition: TAG_POSITIONS.afterend,
        classes: "inline",
        asyncMode: true,
        ruleName: "contest participant",
    });
}

function initializeNijie () {
    // http://nijie.info/view.php?id=208491
    findAndTranslate("artist", "#pro .user_icon .name, .popup_member > a, #login_illust_detail a", {
        classes: "inline",
        ruleName: "artist",
    });

    // https://nijie.info/view.php?id=325606
    findAndTranslate("artist", "#dojin_left > .right > :first-child > a", {
        classes: "inline",
        ruleName: "dojin artist",
    });

    // http://nijie.info/view.php?id=208491

    // https://nijie.info/dic/seiten/d/東方
    
}

function initializeTinami () {
    // http://www.tinami.com/view/1165789

    // Triggers on http://www.tinami.com/creator/profile/10262
    findAndTranslate("artist", "div.cre_name h1", {
        toProfileUrl: (el) => window.location.href,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "artist profile",
    });

    // Triggers on http://www.tinami.com/view/934323
    findAndTranslate("artist", "p:has(>a[href^='/creator/profile/'])", {
        toProfileUrl: linkInChildren,
        ruleName: "illust artist",
    });
}

function initializeNicoSeiga () {
    // http://seiga.nicovideo.jp/tag/艦これ

    // http://seiga.nicovideo.jp/seiga/im7741859

    // http://seiga.nicovideo.jp/user/illust/14767435
    findAndTranslate("artist", ".user_info h1 a", {
        classes: "inline",
        css: /* CSS */`
            .im_head_bar .inner .user ul .user_link .ex-cage-ui-artist-tag a {
                display: inline-block;
                border: none;
                background: none;
                padding: 0;
            }
        `,
        ruleName: "illust artist",
    });

    // http://seiga.nicovideo.jp/user/illust/14767435
    findAndTranslate("artist", "div.lg_txt_illust:has(strong)", {
        classes: "inline",
        tagPosition: TAG_POSITIONS.beforeend,
        toProfileUrl: () => $("a:has(.pankuzu_suffix)").prop("href"),
        ruleName: "illust artist anon",
    });

    // http://seiga.nicovideo.jp/seiga/im7741859
    findAndTranslate("artist", ".user_link > a .user_name", {
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "artist profile",
    });
}

function initializeDeviantArt () {
    watchSiteTheme(document.body, "class", (body) => (
        body.classList.contains("theme-dark") ? "dark" : "light"
    ));

    // Profile page
    // https://www.deviantart.com/adsouto
    findAndTranslate("artist", "h1", {
        toProfileUrl: linkInChildren,
        predicate: "h1:has(>a.user-link)",
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag {
                font-weight: bold;
            }
            .ex-cage-ui-artist-tag[rulename='artist profile'] {
                margin-top: -10px;
            }
        `,
        ruleName: "artist profile",
    });

    // Post page
    // https://www.deviantart.com/koyorin/art/Ruby-570526828
    findAndTranslate("artist", "a.user-link", {
        toProfileUrl: (a) => /** @type {HTMLAnchorElement} */(a).href.replace("/gallery", ""),
        predicate: "main>*>:nth-child(3) :nth-child(2) > a.user-link:not(:has(img))",
        requiredAttributes: "href",
        tagPosition: TAG_POSITIONS.afterParent,
        asyncMode: true,
        onadded: deleteOnUrlChange,
        classes: "inline",
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='illust artist'] {
                margin-left: -0.5em;
            }
            .ex-cage-ui-artist-tag[rulename='illust artist'] + button {
                margin-left: 1em;
            }
        `,
        ruleName: "illust artist",
    });

    // Popup card
    findAndTranslate("artist", "a.user-link", {
        predicate: "body > .popper-portal a.user-link:not(:has(img))",
        asyncMode: true,
        classes: "cage-helper-theme-light",
        ruleName: "artist popup",
    });

}

function initializeHentaiFoundry () {
    // Posts on https://www.hentai-foundry.com/user/DrGraevling/profile
    findAndTranslate("artist", ".galleryViewTable .thumb_square > a:nth-child(4)", {
        classes: "inline",
        ruleName: "thumb artist",
    });

    // Profile tab https://www.hentai-foundry.com/user/DrGraevling/profile
    findAndTranslate("artist", ".breadcrumbs a:contains('Users') + span", {
        toProfileUrl: () => window.location.href,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "main profile tab",
    });

    // Other tabs https://www.hentai-foundry.com/pictures/user/DrGraevling
    findAndTranslate("artist", ".breadcrumbs a[href^='/user/']", {
        classes: "inline",
        ruleName: "sub-profile tab",
    });
}


function cageXUnavailableRoute (path) {
    const post = /^\/([a-z0-9_]{1,15})\/status\/\d+(?:\/(?:photo|video)\/\d+)?\/?$/i.exec(path);
    const profile = /^\/([a-z0-9_]{1,15})(?:\/(?:media|with_replies|highlights|articles|likes))?\/?$/i.exec(path);
    const handle = (post || profile)?.[1];
    if (!handle || /^(?:home|explore|search|i|intent|messages|settings|notifications|login|signup|compose|tos|privacy|bookmarks|communities)$/i.test(handle)) return null;
    return { url: 'https://x.com/' + handle, handle, post: !!post };
}

function cageXNoticeMatches (raw) {
    const text = raw.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
    return /^(?:Account suspended|This account doesn't exist\.?|Hmm\s*(?:\.{3}|…)\s*this page doesn't exist\.(?:\s*Try searching for something else\.)?)$/i.test(text);
}

function cageXUnavailableNotice (column) {
    if (!column || column.querySelector('[data-testid="UserProfileHeader_Items"], [data-testid="UserDescription"], article[data-testid="tweet"]')) return null;
    const walker = document.createTreeWalker(column, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
        const el = node.parentElement;
        if (el && !el.closest('article,[data-testid="tweet"],[data-cage-x-unavailable],script,style,[hidden],[aria-hidden="true"]')
            && (cageXNoticeMatches(node.nodeValue || '') || (el.childNodes.length < 8 && cageXNoticeMatches(el.textContent || '')))) {
            return el.closest('[data-testid="emptyState"]') || el;
        }
    }
    return null;
}

const cageXArchiveKeySetting = 'cageXArchivePairingKey';
function cageXArchiveRequest (url, key) {
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: 'POST', url: 'http://127.0.0.1:8094/helper/x-archive',
            headers: { 'Content-Type': 'application/json', 'X-Cage-Archive-Key': key },
            data: JSON.stringify({ url }), anonymous: true, redirect: 'error', timeout: 12000,
            onload: response => {
                try { resolve({ status: response.status, data: JSON.parse(response.responseText) }); }
                catch { reject(new Error('Archive preview needs CAGE 8.3 running on this computer.')); }
            },
            onerror: () => reject(new Error('Could not reach the local CAGE archive.')),
            ontimeout: () => reject(new Error('The CAGE archive request timed out.')),
            onabort: () => reject(new Error('The CAGE archive request was cancelled.')),
        });
    });
}

function cageXRenderArchive (host, route, isCurrent) {
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `:host{display:block;margin-top:10px;font:inherit}
        p{margin:6px 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}
        .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,110px),1fr));gap:6px}
        figure{display:grid;place-items:center;position:relative;margin:0;aspect-ratio:1;overflow:hidden;border-radius:9px;background:rgba(127,127,127,.14)}
        img{width:100%;height:100%;object-fit:cover} figcaption{font-size:12px;padding:6px}
        button{font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:8px;padding:5px 9px;cursor:pointer}`;
    const body = document.createElement('div');
    root.append(style, body);
    const addText = (value, tag = 'p') => {
        const el = document.createElement(tag); el.textContent = value; body.append(el); return el;
    };
    async function load () {
        if (!isCurrent()) return;
        body.replaceChildren();
        const key = String(GM_getValue(cageXArchiveKeySetting, ''));
        if (!/^[0-9a-f]{64}$/.test(key)) {
            addText('To show the saved bio and media, pair this browser using Tampermonkey → Set CAGE archive key.');
            return;
        }
        addText('Loading saved profile…');
        try {
            const {status, data} = await cageXArchiveRequest(route.url, key);
            if (!isCurrent()) return;
            if (status !== 200) throw new Error(data?.error || 'The archive preview could not be loaded.');
            body.replaceChildren();
            if (typeof data.bio === 'string' && data.bio) {
                addText('Saved bio', 'strong'); addText(data.bio.slice(0, 3000));
            }
            if (Array.isArray(data.media) && data.media.length) {
                addText('Recently saved media', 'strong');
                const grid = document.createElement('div'); grid.className = 'grid'; body.append(grid);
                for (const item of data.media.slice(0, 12)) {
                    const tile = document.createElement('figure');
                    if (typeof item.thumbnail === 'string' && /^[A-Za-z0-9+/=]{1,128000}$/.test(item.thumbnail)) {
                        const image = document.createElement('img'); image.alt = 'Saved image'; image.decoding = 'async';
                        image.src = 'data:image/jpeg;base64,' + item.thumbnail; tile.append(image);
                    } else if (item.kind === 'video') {
                        const label = document.createElement('figcaption'); label.textContent = 'Saved video'; tile.append(label);
                    } else continue;
                    grid.append(tile);
                }
            } else addText('No recent media previews were found for this account.');
            if (data.partial) addText('Some items could not be scanned within the preview limit.');
        } catch (error) {
            if (!isCurrent()) return;
            body.replaceChildren(); addText(error.message);
            const retry = addText('Retry', 'button'); retry.type = 'button'; retry.addEventListener('click', load, {once:true});
        }
    }
    void load();
}

function initializeTwitter () {
    watchSiteTheme(document.body, "style", (body) => (
        chooseBackgroundColorScheme($(body)).theme
    ));

    GM_addStyle(/* CSS */`
        .ex-cage-ui-artist-tag {
            font-family: system-ui, -apple-system, BlinkMacSystemFont,
                "Segoe UI", Roboto, Ubuntu, "Helvetica Neue", sans-serif;
        }
    `);

    // Tags https://twitter.com/mugosatomi/status/1173231575959363584

    // Floating name of a channel https://twitter.com/mugosatomi
    const URLfromLocation = () => (
        `https://twitter.com${safeMatchMemoized(window.location.pathname, /\/\w+/)}`
    );
    const channelNameSelector = "div[data-testid='primaryColumn']>div>:first-child h2>div>div>div";
    // X can expose several matching divs and reuse the same heading during navigation.
    // Keep one CAGE-owned slot for the active header, independent of other userscripts.
    let headerAnchor = null;
    let headerKey = "";
    let unavailablePanel = null;
    let unavailableNotice = null;
    let unavailablePath = '';
    GM_registerMenuCommand('Set CAGE archive key', () => {
        const input = window.prompt('Paste the key from CAGE → File → Copy Cage Helper archive key. Leave blank to unpair.', '');
        if (input === null) return;
        const key = input.trim().toLowerCase();
        if (key && !/^[0-9a-f]{64}$/.test(key)) { window.alert('That is not a valid CAGE archive key.'); return; }
        GM_setValue(cageXArchiveKeySetting, key);
        unavailablePanel?.remove();
        updateChannelHeader();
    });
    function updateUnavailablePanel () {
        const path = window.location.pathname;
        const route = cageXUnavailableRoute(path);
        const column = route && document.querySelector('[data-testid="primaryColumn"]');
        const notice = cageXUnavailableNotice(column);
        if (notice && unavailableNotice === notice && unavailablePath === path && unavailablePanel?.isConnected) return true;
        unavailablePanel?.remove(); unavailablePanel = null;
        unavailableNotice = notice; unavailablePath = path;
        if (!notice) return false;
        const panel = document.createElement('section');
        panel.dataset.cageXUnavailable = '';
        panel.style.cssText = 'margin:12px 16px;padding:12px 14px;border:1px solid rgba(127,127,127,.4);border-radius:14px;font:inherit;min-width:0';
        const label = document.createElement('strong'); label.textContent = (route.post ? 'CAGE lookup' : 'Saved in CAGE') + ' · @' + route.handle + ' ';
        panel.append(label);
        const wrapper = notice.matches('[data-testid="emptyState"]') ? notice : null;
        if (wrapper) wrapper.after(panel); else column.append(panel);
        unavailablePanel = panel;
        const isCurrent = () => unavailablePanel === panel && panel.isConnected && notice.isConnected && location.pathname === path;
        void renderCageProfile(label, route.url, { classes: 'inline', matchesOnly: true, isCurrent });
        if (!route.post) {
            const archive = document.createElement('div'); panel.append(archive); cageXRenderArchive(archive, route, isCurrent);
        }
        return true;
    }
    function updateChannelHeader () {
        const element = updateUnavailablePanel() ? null : document.querySelector(channelNameSelector);
        const url = element ? URLfromLocation() : "";
        const key = url ? getCageProfileUrlKey(url) : "";
        const currentSlot = headerAnchor && cageProfileSlots.get(headerAnchor)?.get(headerKey);
        if (element === headerAnchor && key === headerKey && currentSlot?.isConnected) return;
        if (currentSlot) {
            cageWatchedBadges.delete(currentSlot);
            currentSlot.remove();
            cageProfileSlots.get(headerAnchor)?.delete(headerKey);
        }
        headerAnchor = element;
        headerKey = key;
        if (!element || !key) return;
        findAndTranslate("artist", element, {
            toProfileUrl: () => url,
            classes: "inline",
            ruleName: "channel header 1",
            isCurrent: () => headerAnchor === element && headerKey === key
                && getCageProfileUrlKey(URLfromLocation()) === key,
        });
    }
    let headerUpdateQueued = false;
    function scheduleHeaderUpdate () {
        if (headerUpdateQueued) return;
        headerUpdateQueued = true;
        requestAnimationFrame(() => {
            headerUpdateQueued = false;
            updateChannelHeader();
        });
    }
    new MutationObserver(scheduleHeaderUpdate).observe(document.body, {
        childList: true, subtree: true, characterData: true,
    });
    window.addEventListener("popstate", scheduleHeaderUpdate);
    updateChannelHeader();

    // Tweet, expanded tweet, comment authors, "in this photo", people in sidebar
    // https://twitter.com/mugosatomi/status/1173231575959363584
    // https://twitter.com/Merryweatherey/status/1029008151411023872/media_tags
    findAndTranslate("artist", "div.r-1wbh5a2.r-18u37iz", {
        predicate: `div:has(>div>a.r-1wbh5a2[tabindex])`,
        toProfileUrl: linkInChildren,
        asyncMode: true,
        classes: "inline",
        css: /* CSS */`
            /* "in this photo", people in sidebar */
            [data-testid='UserCell'] .ex-cage-ui-artist-tag {
                display: block;
                margin-left: 0;
            }
        `,
        ruleName: "tweet/comment author",
    });

    // Quoted tweets https://twitter.com/Murata_Range/status/1108340994557140997
    findAndTranslate("artist", "div.r-1wvb978", {
        predicate: "[data-testid=User-Name] [tabindex]:not([role]) > div",
        toProfileUrl: (el) => `https://twitter.com/${el.textContent?.slice(1)}`,
        asyncMode: true,
        classes: "inline",
        css: /* CSS */`
            [data-testid=User-Name] [tabindex]:not([role]) {
                flex-direction: row;
            }
        `,
        ruleName: "quoted tweet author",
    });

    // User card info
    findAndTranslate("artist", "a", {
        predicate: "div.r-nsbfu8 a + div a",
        tagPosition: TAG_POSITIONS.afterParent,
        asyncMode: true,
        ruleName: "artist popup",
    });
}

function initializeArtStation () {
    /** @param {string|null} ref */
    const getArtistName = (ref) => {
        if (!ref) return "";
        if (ref.startsWith("/")) {
            const word = ref.match(/[\w-]+/i);
            if (word) return word[0];
        } else if (ref.startsWith("https://www")) {
            const word = ref.match(/artstation\.com\/([\w-]+)/i);
            if (word) return word[1];
        } else if (ref.startsWith("https://")) {
            const word = ref.match(/\/\/([\w-]+)\.artstation\.com/i);
            if (word) return word[1];
        }
        return "";
    };

    /** @param {HTMLElement} el */
    function toFullURL (el) {
        let artistName = getArtistName(el.getAttribute("href"))
             || getArtistName(window.location.href);
        if (artistName === "artwork") artistName = "";
        if (!artistName) {
            return "";
        }

        return `https://www.artstation.com/${artistName}`;
    }

    // https://www.artstation.com/jubi
    // https://www.artstation.com/jubi/*
    findAndTranslate("artist", "h1", {
        predicate: ".user-info > h1",
        toProfileUrl: toFullURL,
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='artist profile'] {
                margin: -8px 0 2px;
            }
        `,
        ruleName: "artist profile",
        // The artist name is removed when the profile page is a bit scrolled
        onadded: ($tag) => {
            const h1 = $tag.prev().get(0);
            const container = $tag.parent().get(0);
            new MutationObserver((_, observer) => {
                if (!container.contains(h1)) {
                    $tag.remove();
                    observer.disconnect();
                }
            }).observe(container, { childList: true });
        },
    });

    // https://www.artstation.com/artwork/0X40zG
    findAndTranslate("artist", "h3", {
        predicate: ".project-author-name > h3:has(a)",
        tagPosition: TAG_POSITIONS.afterend,
        toProfileUrl: linkInChildren,
        asyncMode: true,
        ruleName: "illust artist",
    });

    // Hover card
    findAndTranslate("artist", "a", {
        requiredAttributes: "href",
        predicate: (el) => el.matches(".hover-card-name > a:first-child"),
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='artist popup'] {
                font-size: 12pt;
                margin-top: -10px;
            }
        `,
        ruleName: "artist popup",
    });

    // https://www.artstation.com/jubi/following
    // https://www.artstation.com/jubi/followers
    findAndTranslate("artist", "h3.user-name", {
        asyncMode: true,
        classes: "inline",
        ruleName: "artist followers",
    });

    // Default personal websites:
    // https://jubi.artstation.com/
    // https://anninosart.artstation.com/
    // Customized personal websites:
    // https://inawong.artstation.com/
    // https://kastep.artstation.com/
    // https://tinadraw.artstation.com/
    // https://dylan-kowalski.artstation.com/
    findAndTranslate("artist", ".site-title a", {
        toProfileUrl: toFullURL,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='personal sites'] {
                font-size: 12pt;
                line-height: 100%;
                margin-top: -10px;
            }
            .ex-cage-ui-artist-tag[rulename='personal sites'] a {
                font-size: 12pt;
            }
        `,
        ruleName: "personal sites",
    });
}

function initializeSauceNAO () {
    $(".resulttitle, .resultcontentcolumn")
        .contents()
        .filter((i, el) => el.nodeType === 3) // Get text nodes
        .replaceWith(function fn () {
            return $(this)
                .text()
                .split(", ")
                .map((str) => `<span class="target">${str}</span>`)
                .join(", ");
        });

    // https://saucenao.com/search.php?db=999&url=http%3A%2F%2Fmedibangpaint.com%2Fwp-content%2Fuploads%2F2015%2F05%2Fgallerylist-04.jpg
    // https://saucenao.com/search.php?db=999&url=http%3A%2F%2Fpastyle.net%2FPLFG-0001_MelangelicTone%2Fimage%2Fartwork_MelangelicTone.jpg
    findAndTranslate("artist", [
        "strong:contains('Member:')+a",
        "strong:contains('Author:')+a",
        "strong:contains('Twitter:')+a",
        "strong:contains('User ID:')+a",
    ].join(","), {
        classes: "inline",
        ruleName: "artist by link",
        toProfileUrl: (el) => {
            const a = /** @type {HTMLAnchorElement} */(el);
            if (!a.href.startsWith("https://twitter.com/")) return a.href;
            return [
                `https://twitter.com/${a.textContent?.slice(1)}`,
                `https://twitter.com/intent/user?user_id=${a.href.match(/\d+/)?.[0]}`,
            ];
        },
    });

    findAndTranslate("artistByName", ".resulttitle .target", {
        tagPosition: TAG_POSITIONS.beforebegin,
        classes: "inline",
        css: /* CSS */`
            .ex-cage-ui-artist-tag + .target {
                display: none;
            }
        `,
        ruleName: "artist by name",
    });

}

function initializeMastodon () {
    watchSiteTheme(document.body, "class", (body) => (
        body.classList.contains("theme-default") ? "dark" : "light"
    ));

    GM_addStyle(/* CSS */`
        .ex-cage-ui-artist-tag {
            line-height: 100%;
        }
    `);

    // https://pawoo.net/@yamadorikodi
    // https://baraag.net/@casytay
    // artist name in channel header
    findAndTranslate("artist", "span", {
        predicate: ".account__header__tabs__name small span",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "artist profile",
        asyncMode: true,
    });

    // Post author, commenter
    // can include re-posted messages from other ActivityPub sites
    findAndTranslate("artist", "span.display-name__account", {
        predicate: "div.status span.display-name__account",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "post/comment author",
        asyncMode: true,
    });

    // Expanded post author
    // https://pawoo.net/@mayumani/102910946688187767
    findAndTranslate("artist", "span.display-name__account", {
        predicate: "div.detailed-status span.display-name__account",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "expanded post author",
        asyncMode: true,
    });

    // Cards of following users and followers
    // https://pawoo.net/@yamadorikodi/following
    findAndTranslate("artist", "span.display-name__account", {
        predicate: "div.account span.display-name__account",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "artist followers",
        asyncMode: true,
    });

    // Tags inside tweet
    // https://pawoo.net/@SilSinn9801/111354884652386567

    // Tags bar
    // https://baraag.net/@casytay/111370093922321621
    
}

function initializeTweetDeck () {
    watchSiteTheme(document.body, "data-nightmode", (body) => (
        body.dataset.nightmode === "true" ? "dark" : "light"
    ));

    GM_addStyle(/* CSS */`
        .tweet .ex-cage-ui-artist-tag {
            flex-grow: 100;
        }
    `);
    // https://tweetdeck.twitter.com/

    // User card info
    findAndTranslate("artist", "p.username", {
        asyncMode: true,
        ruleName: "artist info",
    });

    // Tweet authors and comments
    findAndTranslate("artist", "a.account-link", {
        predicate: "a:has(.username)",
        asyncMode: true,
        classes: "inline",
        ruleName: "tweet/comment author",
    });
}

function initializePixivFanbox () {
    /** @param {string} userNick */
    const getPixivLink = async (userNick) => {
        // Use direct query
        const resp = await fetch(`https://api.fanbox.cc/creator.get?creatorId=${userNick}`)
            .then((r) => r.json());
        return `https://www.pixiv.net/users/${resp.body.user.userId}`;
    };
    const getPixivLinkMemoized = _.memoize(getPixivLink);

    /**
     * @param {Omit<TranslationOptions, "mode">} options
     * @param {HTMLElement} el
     */
    const addPixivTranslation = (options, el) => {
        const url = new URL(el.closest("a")?.href ?? window.location.href);
        const userNick = url.host === "www.fanbox.cc"
            ? url.pathname.match(/[\w-]+/)?.[0]
            : url.host.match(/[\w-]+/)?.[0];
        if (!userNick) return null;
        getPixivLinkMemoized(userNick)
            .then((pixivLink) => findAndTranslate("artist", el, {
                ...options,
                toProfileUrl: () => pixivLink,
            }));
        // Allow to translate artist by fanbox link
        return url.origin;
    };

    // https://agahari.fanbox.cc/
    // channel header
    findAndTranslate("artist", "a", {
        predicate: "h1 > a",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            classes: "inline",
            ruleName: "channel header pixiv",
        }),
        classes: "inline",
        ruleName: "channel header fanbox",
    });

    // Creators on the index page https://www.fanbox.cc/
    findAndTranslate("artist", "div", {
        predicate: "div[class^=Creator__Name]",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            classes: "inline",
            ruleName: "find creator index pixiv",
        }),
        ruleName: "find creator index",
        css: /* CSS */`
            div[class^=Creator__Name] {
                margin: -6px;
            }
        `,
    });

    // Find more creators https://www.fanbox.cc/creators/find
    findAndTranslate("artist", "a", {
        predicate: "a[class^=styled__UserNameText]",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            classes: "inline",
            ruleName: "find creator more pixiv",
        }),
        ruleName: "find creator more",
        classes: "inline",
    });

    // Front page - supported creators list
    findAndTranslate("artist", "div", {
        predicate: "div[class^=PlanOnlyUserInfo__UserName]",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            tagPosition: TAG_POSITIONS.beforeend,
            ruleName: "supported pixiv",
        }),
        tagPosition: TAG_POSITIONS.beforeend,
        css: /* CSS */`
            div[class^=PlanOnlyUserInfo__UserName]:has(.ex-cage-ui-artist-tag) {
                line-height: 20px !important;
            }
        `,
        ruleName: "supported fanbox",
    });

    // Front page - feed
    findAndTranslate("artist", "div", {
        predicate: "div[class^=PostItem__UserName]",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            classes: "inline",
            tagPosition: TAG_POSITIONS.beforeend,
            ruleName: "post pixiv",
        }),
        classes: "inline",
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "post fanbox",
    });

    // https://morinohon.fanbox.cc/posts/5055514
    // post tags

    // https://morinohon.fanbox.cc/tags/ブレイブソード×ブレイズソウル
    // searched tag
    
}

function initializeMisskey () {
    // Hashtags
    // https://misskey.io/tags/ブルアカ
    // https://misskey.art/tags/ブルアカ
    // https://misskey.design/tags/ブルアカ

    // Artist name in floating header
    // https://misskey.io/@ixy194
    // https://misskey.art/@Igiroitsu
    // https://misskey.design/@milcho1129
    // https://misskey.art/@ixy194@misskey.io
    // But not on note's page:
    // https://misskey.io/notes/9bxaf592x6
    // https://misskey.art/notes/9em92xdrid
    // https://misskey.design/notes/9eh5y6d2rz
    findAndTranslate("artist", ".xpJo5", {
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='artist header'] {
                font-size: .8em;
                font-weight: 400;
            }
        `,
        ruleName: "artist header",
    });

    // Artist name in profile
    findAndTranslate("artist", "span", {
        predicate: ".username > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        ruleName: "artist profile",
    });

    // Artist name in note
    findAndTranslate("artist", "span", {
        predicate: ".x1TBL > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        classes: "inline",
        ruleName: "artist note",
    });

    // Artist name in note comment
    findAndTranslate("artist", "span", {
        predicate: ".xBLVI > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        classes: "inline",
        ruleName: "artist note comment",
    });

    // Artist name in popup
    // (hover profile picture)
    findAndTranslate("artist", "span", {
        predicate: ".x8X77 > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        ruleName: "artist popup",
    });

    // Artist name in re-notes/reactions
    // (re-notes/reactions tabs under a note)
    findAndTranslate("artist", "span", {
        predicate: ".xsb3x > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        ruleName: "artist re-note",
    });
}

function initializeFantia () {
    // Artist name on profile/work page
    // https://fantia.jp/fanclubs/15340
    // https://fantia.jp/posts/2032060
    findAndTranslate("artist", "h1.fanclub-name", {
        toProfileUrl: linkInChildren,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        asyncMode: false,
        ruleName: "artist header",
    });

    // Artist name on work cards
    // https://fantia.jp/ (投稿, 商品, コミッション tabs)
    findAndTranslate("artist", "a", {
        predicate: (el) => (
            el.matches(".module-author > a:first-of-type") && !!el.getAttribute("href")
        ),
        requiredAttributes: "href",
        tagPosition: {
            insertTag: ($container, $elem) => $container.prev().append($elem),
            findTag: ($container) => $container.prev().has(TAG_SELECTOR),
            getTagContainer: ($elem) => $elem.parent(".module-author").next(".module-author>a"),
        },
        asyncMode: true,
        css: /* CSS */`
            .module-author {
                display: flex;
                align-items: center;
            }
            .module-author .fanclub-name {
                line-height: unset !important;
            }
            .module-author .ex-cage-ui-artist-tag {
                font-size: 85%;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .module-author .ex-cage-ui-artist-tag a {
                position: relative;
                z-index: 1000;
            }
        `,
        ruleName: "artist card",
    });

    // All the tags
    // https://fantia.jp/posts/2032060
    
}

function initializeSkeb () {
    // Artist name on profile page
    // https://skeb.jp/@coconeeeco
    findAndTranslate("artist", "div.title", {
        predicate: "div.hero-foot div.title:first-child",
        asyncMode: true,
        classes: "inline title is-5",
        onadded: preventSiteNavigation,
        ruleName: "artist profile page",
    });

    // Artist name on work page
    // https://skeb.jp/@coconeeeco/works/34
    findAndTranslate("artist", "div.subtitle", {
        predicate: "div.image-column + div.column div.title + div.subtitle",
        asyncMode: true,
        classes: "subtitle is-7",
        onadded: preventSiteNavigation,
        ruleName: "artist work page",
    });

    // Artists on index page
    // https://skeb.jp/
    findAndTranslate("artist", "div.user-card-screen-name", {
        asyncMode: true,
        classes: "subtitle is-7",
        onadded: preventSiteNavigation,
        ruleName: "artist index page",
    });
}

function initializeCiEn () {
    const getNormalizedUrl = (/** @type {HTMLElement} */ el) => {
        const a = /** @type {HTMLAnchorElement} */(el);
        return `https://ci-en.net/creator/${safeMatchMemoized(a.href, /\/creator\/(\d+)/, 1)}`;
    };

    // Artist name
    // In profile: https://ci-en.dlsite.com/creator/4126
    // In article: https://ci-en.dlsite.com/creator/4126/article/1035340
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-grid-account-name .e-title > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterend,
        classes: "inline",
        ruleName: "artist profile",
    });

    // Artist in article card by followed artists
    // https://ci-en.dlsite.com/mypage
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-card-article .c-card-content .e-title > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterParent,
        ruleName: "artist article card",
    });

    // Artist in article card in ranking
    // https://ci-en.dlsite.com/mypage
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-card-article-ranking .c-card-article-ranking-name .l-media-content > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterend,
        ruleName: "artist article ranking card",
    });

    // Artist in artist card in artist recommendations
    // https://ci-en.dlsite.com/mypage
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-card-creator .c-card-header .e-title > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterParent,
        ruleName: "artist creator card",
    });

    // Artist in artist card in artist ranking
    // https://ci-en.dlsite.com/mypage
    // https://ci-en.dlsite.com/ranking/creators/daily?categoryId=1
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-card-creator-archives .c-card-creator-archives-name .e-title > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterParent,
        ruleName: "artist creator ranking card",
    });

    // Tags in article
    // https://ci-en.dlsite.com/creator/4126/article/1035340

    // Tags in sidebar
    // https://ci-en.dlsite.com/creator/4126/article/1035340
    
}

function initializeBluesky () {
    const toProfileUrl = (/** @type {HTMLElement} */ el) => `https://bsky.app/profile/${(el.textContent ?? "")
        .replace(/^[\s\u202A-\u202C]*@/, "")
        .replace(/[\s\u202A-\u202C]*$/, "")}`;

    // Hashtag in post
    // https://bsky.app/profile/yitsunemelody.bsky.social/post/3l6y6kk5t6t26

    // Artist tag in header
    // https://bsky.app/profile/iktd13.bsky.social
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "div[data-testid='profileView'] > :first-child > :first-child > :first-child > :nth-child(2) > :nth-child(2) > div:nth-child(2)",
        tagPosition: TAG_POSITIONS.afterend,
        toProfileUrl,
        ruleName: "artist profile",
    });

    // Post/reply author
    // https://bsky.app
    // https://bsky.app/profile/iktd13.bsky.social
    // https://bsky.app/profile/kanikamadayo.bsky.social/post/3l6pnkjfnhq2b
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: "a[href^='/profile/'][aria-label]+a[href^='/profile/']",
        classes: "inline",
        toProfileUrl,
        ruleName: "artist post",
    });

    // Artist tag in feed
    // https://bsky.app
    // https://bsky.app/profile/iktd13.bsky.social
    findAndTranslate("artist", "div", {
        asyncMode: true,
        predicate: "main~div[style*='position: absolute'] div+a > div > :nth-child(2)",
        toProfileUrl,
        ruleName: "artist popup",
    });

    // Artist tag in thread root
    // https://bsky.app/profile/ixy.bsky.social/post/3l6up3iiokn2i
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "div[data-testid^='postThreadItem-by-'] > :first-child > a > :first-child > :first-child > :first-child > :last-child",
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        toProfileUrl,
        ruleName: "artist post thread root",
    });

    // Artist tag in search autocomplete
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "a[data-testid^='searchAutoCompleteResult-'] div:nth-child(2) > div:nth-child(2):not(:has(*))",
        toProfileUrl,
        ruleName: "artist search autocomplete",
    });

    // Artist tag in people search results
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "div[style*='display: flex'] a[href^='/profile/'][role='link'] div:nth-child(2) > div:nth-child(2):not(:has(*))",
        toProfileUrl,
        ruleName: "people search result",
    });

    // Artist tag in followers and following
    // https://bsky.app/profile/emistations.bsky.social/follows
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "div[style*='display: flex'] div:is([data-testid='profileFollowsScreen'], [data-testid='profileFollowersScreen']) a > :first-child > :nth-child(2) > :nth-child(2)",
        toProfileUrl,
        ruleName: "people search result",
    });
}

function initializeWeibo () {
    watchSiteTheme(document.documentElement, "data-theme", (html) => {
        switch (html.dataset.theme) {
            case "dark": return "dark";
            case "light": return "light";
            default: return "auto";
        }
    });

    const url = (/** @type {string} */ id) => (id ? `https://www.weibo.com/u/${id}` : "");

    // Profile page
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "div", {
        asyncMode: true,
        predicate: "div[class^='ProfileHeader_name_']",
        toProfileUrl: (el) => url(safeMatchMemoized(
            $(el).parent().parent().nextAll("a")
                .prop("href"),
            /to_uid=(\d+)/,
            1,
        )),
        classes: "inline",
        ruleName: "artist profile",
    });

    // feed post, post page
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: "article header a[href^='/u/']:not([aria-label])",
        classes: "inline",
        ruleName: "artist post",
    });

    // feed re-post
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: "article header a[href^='/n/']",
        toProfileUrl: (el) => url(safeMatchMemoized(
            $(el).parent().next().find("a")
                .prop("href"),
            /\d+/,
        )),
        classes: "inline",
        ruleName: "artist re-post",
        css: /* CSS */`[rulename="artist re-post"] { margin-right: 1ch }`,
    });

    // user popup
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".popcard > :first-child > :first-child a[class*='PopCard_']",
        toProfileUrl: (el) => url(safeMatchMemoized(
            $(el).parents(".popcard").find("a[href^='/u/page/follow/']").prop("href"),
            /\d+/,
        )),
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        css: /* CSS */`[rulename="artist popup"] { text-shadow: 0 0 5px black }`,
        ruleName: "artist popup",
    });

    // post comment
    // https://www.weibo.com/7500749495/Pg5a5oHtp
    findAndTranslate("artist", "a[usercard][to]", {
        asyncMode: true,
        predicate: "#scroller a",
        classes: "inline",
        ruleName: "post commenter",
    });

    // post tag
    // https://www.weibo.com/7500749495/Pg2WWBzUr

    // recommended user on sidebar
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".wbpro-side[page='profileRecom'] a + div > a:first-child",
        onadded: preventSiteNavigation,
        css: /* CSS */`[rulename="sidebar user"] { font-size: 13px }`,
        ruleName: "sidebar user",
    });
}

function initializeWeiboMobile () {
    const url = (/** @type {string} */ id) => (id ? `https://www.weibo.com/u/${id}` : "");

    // Profile page
    // https://m.weibo.cn/u/7500749495
    findAndTranslate("artist", "span.txt-shadow", {
        asyncMode: true,
        predicate: ".profile-cover .mod-fil-n span",
        toProfileUrl: () => url(safeMatchMemoized(window.location.pathname, /\d+/)),
        classes: "inline txt-shadow",
        ruleName: "artist profile",
    });

    // feed post
    // https://m.weibo.cn/u/7500749495
    findAndTranslate("artist", "h3", {
        asyncMode: true,
        predicate: "a:not([href]) > h3",
        toProfileUrl: (el) => {
            let node = el.parentElement;
            let id;
            // eslint-disable-next-line no-underscore-dangle, max-len, no-cond-assign
            while (node && !(id = /** @type {any} */ (node).__vue__?._data?.carddata?.mblog?.user?.id)) {
                node = node.parentElement;
            }
            if (!node || !id) return null;
            return url(id);
        },
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        onadded: preventSiteNavigation,
        ruleName: "feed post",
    });

    // post page
    // https://m.weibo.cn/detail/5138330935886987
    findAndTranslate("artist", "h3", {
        asyncMode: true,
        predicate: "[href^='/profile/'] > h3",
        toProfileUrl: (el) => url(
            safeMatchMemoized(/** @type {HTMLAnchorElement} */ (el.parentElement).href, /\d+/),
        ),
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        onadded: preventSiteNavigation,
        ruleName: "post author",
    });

    // post tag
    // https://m.weibo.cn/detail/5138330935886987

    // post commenter
    // https://m.weibo.cn/detail/5138330935886987
    findAndTranslate("artist", "h4", {
        asyncMode: true,
        predicate: ".comment-content .card-main h4",
        toProfileUrl: (el) => {
            let node = el.parentElement;
            let id;
            // eslint-disable-next-line no-underscore-dangle, max-len, no-cond-assign
            while (node && !(id = /** @type {any} */ (node).__vue__?._props?.item?.user?.id)) {
                node = node.parentElement;
            }
            if (!node || !id) return null;
            return url(id);
        },
        classes: "inline",
        ruleName: "post commenter",
    });
}

function initializeXiaohongshu () {
    // Tags in post

    // Artist tag in post preview
    findAndTranslate("artist", "span.name", {
        asyncMode: true,
        predicate: ".note-item .author span.name",
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "artist note card",
    });

    // Artist tag in post
    findAndTranslate("artist", "span.username", {
        asyncMode: true,
        predicate: ".note-container .author-container span.username",
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "artist note",
    });

    // Artist tag in profile
    findAndTranslate("artist", "div.user-name", {
        asyncMode: true,
        predicate: ".user div.user-name",
        toProfileUrl: (el) => window.location.href,
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "artist profile",
    });
}

function initializeReddit () {
    const getRedditUserName = (/** @type {string} */ href) => {
        const { pathname, hostname } = new URL(href);
        if (!hostname.endsWith("reddit.com")) return "";
        return safeMatchMemoized(pathname, /^\/(?:user|u)\/([\w-]+)\/?$/, 1);
    };

    const getRedditSubredditName = (/** @type {string} */ href) => {
        const { pathname, hostname } = new URL(href);
        if (!hostname.endsWith("reddit.com")) return "";
        return safeMatchMemoized(pathname, /^\/r\/([^/]+)\/?$/, 1);
    };

    const toProfileUrl = (/** @type {HTMLElement} */ el) => {
        const username = getRedditUserName(/** @type {HTMLAnchorElement} */(el).href);
        return username ? `https://www.reddit.com/user/${username}` : null;
    };

    // User links in posts/comments and profile listings.
    findAndTranslate("artist", "a[href]", {
        asyncMode: true,
        predicate: (el) => !!getRedditUserName(/** @type {HTMLAnchorElement} */(el).href),
        toProfileUrl,
        classes: "inline",
        ruleName: "artist user link",
    });

    // Subreddit links.
    
}

const CAGE_INLINE_HOSTS = new Set(["artstation.com", "baraag.net", "bsky.app", "ci-en.dlsite.com", "ci-en.net", "deviantart.com", "dic.pixiv.net", "fanbox.cc", "fantia.jp", "hentai-foundry.com", "m.weibo.cn", "misskey.art", "misskey.design", "misskey.io", "mobile.twitter.com", "nijie.info", "pawoo.net", "reddit.com", "saucenao.com", "seiga.nicovideo.jp", "skeb.jp", "tweetdeck.twitter.com", "twitter.com", "www.pixiv.net", "www.tinami.com", "www.weibo.com", "www.xiaohongshu.com", "x.com"]);
const CAGE_INLINE_SUFFIXES = ["artstation.com", "fanbox.cc", "reddit.com"];
const cageHostIs = (host, base) => host === base || host.endsWith(`.${base}`);

function cageGenericProfile (value) {
    const url = cageHttpUrl(value);
    if (!url) return null;
    const h = url.hostname;
    const p = url.pathname;
    const host = (...names) => names.some(name => cageHostIs(h, name));
    const pick = pattern => p.match(pattern)?.[0];
    let path;
    let keepQuery = false;
    if (host("tiktok.com")) path = pick(/^\/@[\w.-]+(?=\/|$)/);
    else if (/^(?:www\.)?(?:kemono|coomer|nekohouse|pawchive)\.(?:su|party|cr|st|com|net|org|cc|to|me|io)$/i.test(h)) {
        path = pick(/^\/[\w-]+\/user\/[\w.:%@-]+(?=\/|$)/);
    } else if (host("newgrounds.com") && !["www.newgrounds.com", "newgrounds.com"].includes(h)) {
        if (["art", "audio", "uploads", "img", "static", "games", "www"].includes(h.split(".")[0])) return null;
        path = "/";
    } else if (host("tumblr.com")) {
        if (["tumblr.com", "www.tumblr.com"].includes(h)) {
            path = pick(/^\/[\w-]+(?=\/|$)/);
            if (/^\/(?:dashboard|explore|login|register|search|tagged|settings|inbox|following|likes|new|blog|privacy|policy|about|help|communities|reblog|following|directory)$/i.test(path || "")) return null;
        } else if (/^[\w-]+\.tumblr\.com$/.test(h) && !/^(?:assets|static|media|support|help|staff)\./.test(h)) path = "/";
    } else if (host("patreon.com")) {
        path = pick(/^\/(?:c|m)\/[\w.-]+(?=\/|$)/);
        if (!path && /^\/user\/?$/.test(p) && /^\d+$/.test(url.searchParams.get("u") || "")) {
            path = "/user";
            url.search = `?u=${url.searchParams.get("u")}`;
            keepQuery = true;
        }
        if (!path) {
            path = pick(/^\/[\w-]+(?=\/(?:home|posts|membership|about)(?:\/|$)|\/?$)/);
            if (/^\/(?:home|posts|login|signup|create|settings|user|explore|search|messages|policy|about|help|pricing|product|shop|c|m)$/i.test(path || "")) return null;
        }
    } else if (host("discord.com", "discordapp.com")) path = pick(/^\/channels\/@me\/\d+(?=\/|$)/);
    else if (host("poipiku.com")) path = pick(/^\/\d+(?=\/|$)/);
    else if (host("xfolio.jp")) path = pick(/^\/(?:[a-z]{2}\/)?portfolio\/[\w.-]+(?=\/|$)/);
    else if (host("flickr.com")) path = pick(/^\/(?:people|photos)\/[\w.@-]+(?=\/|$)/);
    else if (host("redgifs.com")) path = pick(/^\/users\/[\w.-]+(?=\/|$)/);
    else if (host("pornhub.com")) path = pick(/^\/(?:model|pornstar|user)\/[\w.-]+(?=\/|$)/);
    else if (host("xhamster.com")) path = pick(/^\/users\/[\w.-]+(?=\/|$)/);
    else if (host("xvideos.com")) path = pick(/^\/(?:profiles|pornstars|channels)\/[\w.-]+(?=\/|$)/);
    else if (host("instagram.com")) {
        path = pick(/^\/[\w.]+(?=\/(?:reels|tagged)(?:\/|$)|\/?$)/);
        if (/^\/(?:p|tv|reel|reels|stories|explore|accounts|direct|about|legal|api|developer|web)$/i.test(path || "")) return null;
    } else if (host("youtube.com")) {
        path = pick(/^\/(?:@[^/]+|(?:channel|c|user)\/[\w.-]+)(?=\/|$)/);
        const playlist = url.searchParams.get("list");
        if (!path && /^\/playlist\/?$/.test(p) && /^[\w-]+$/.test(playlist || "")) {
            path = "/playlist";
            url.search = `?list=${playlist}`;
            keepQuery = true;
        }
    } else if (host("pixiv.me")) path = pick(/^\/[^/]+(?=\/?$)/);
    else if (host("pixiv.net")) path = pick(/^\/(?:[a-z]{2}\/)?(?:fanbox\/creator|users)\/\d+(?=\/|$)/);
    else if (host("deviantart.com") && !h.startsWith("www.")) {
        path = h === "deviantart.com" ? pick(/^\/[\w-]+(?=\/?$)/) : "/";
    } else if (host("twitter.com", "x.com")) {
        path = pick(/^\/(?:i\/user\/\d+|[\w]{1,15})(?=\/|$)/);
        if (/^\/(?:i|home|explore|search|notifications|messages|settings|compose|intent|login|signup|tos|privacy|hashtag)$/i.test(path || "")) return null;
    } else if (/^(?:mastodon\.(?:social|online|art|world)|mstdn\.jp|misskey\.[\w-]+|baraag\.net|pawoo\.net)$/.test(h)) {
        path = pick(/^\/(?:@[^/]+|users\/[\w-]+)(?=\/|$)/);
    }
    if (!path) return null;
    url.pathname = path;
    url.hash = "";
    if (!keepQuery) url.search = "";
    return url.href;
}

function cageInlineProfile (value) {
    const url = cageHttpUrl(value);
    if (!url) return null;
    const h = url.hostname, p = url.pathname;
    let path;
    const get = pattern => p.match(pattern)?.[0];
    if (cageHostIs(h, "x.com") || cageHostIs(h, "twitter.com")) {
        if (!/^\/(?:i\/user\/\d+|\w{1,15})(?:\/(?:media|with_replies|highlights|articles|likes))?\/?$/.test(p)) return null;
        return cageGenericProfile(url.href);
    }
    if (cageHostIs(h, "pixiv.net")) {
        path = get(/^\/(?:[a-z]{2}\/)?(?:fanbox\/creator|users)\/\d+(?=\/|$)/);
        if (!path || !/^\/?(?:artworks|illustrations|manga|bookmarks|novels)?\/?$/.test(p.slice(path.length))) return null;
    } else if (cageHostIs(h, "fanbox.cc")) {
        path = get(/^\/@[\w.-]+(?=\/?$)/);
        if (!path && /^[\w-]+\.fanbox\.cc$/.test(h) && h !== "www.fanbox.cc" && /^\/(?:posts|plans|about)?\/?$/.test(p)) path = "/";
    } else if (h === "bsky.app") path = get(/^\/profile\/[^/]+(?=(?:\/(?:media|replies|likes|feeds|lists))?\/?$)/);
    else if (cageHostIs(h, "reddit.com")) {
        const id = p.match(/^\/(?:user|u)\/([\w-]+)(?:\/(?:submitted|comments|overview))?\/?$/i)?.[1];
        if (id) return `https://www.reddit.com/user/${id}`;
    } else if (h === "fantia.jp") path = get(/^\/fanclubs\/\d+(?=\/?$)/);
    else if (h === "www.deviantart.com" || h === "deviantart.com") {
        path = get(/^\/[\w-]+(?=(?:\/(?:gallery|about|posts|favourites))?\/?$)/);
        if (/^\/(?:watch|daily-deviations|topic|search|join|login|shop|forums|users|collections)$/i.test(path || "")) return null;
    } else if (cageHostIs(h, "artstation.com")) {
        if (/^[\w-]+\.artstation\.com$/.test(h) && h !== "www.artstation.com" && /^\/(?:portfolio|about)?\/?$/.test(p)) path = "/";
        else if (h === "www.artstation.com") {
            path = get(/^\/[\w-]+(?=\/?$)/);
            if (/^\/(?:artwork|projects|marketplace|learning|jobs|search|community|prints|blogs|about|login)$/i.test(path || "")) return null;
        }
    } else if (h === "skeb.jp") path = get(/^\/@[\w.-]+(?=\/?$)/);
    else if (/^(?:misskey\.[\w-]+|baraag\.net|pawoo\.net)$/.test(h)) path = get(/^\/(?:@[^/]+|users\/[\w-]+)(?=\/?$)/);
    else if (h === "nijie.info" && p === "/members.php" && /^\d+$/.test(url.searchParams.get("id") || "")) return `${url.origin}${p}?id=${url.searchParams.get("id")}`;
    else if (h === "www.hentai-foundry.com") path = get(/^\/user\/[\w-]+(?=\/(?:profile|pictures|stories)\/?$|\/?$)/);
    else if (h === "ci-en.net" || h === "ci-en.dlsite.com") path = get(/^\/creator\/\d+(?=\/?$)/);
    else if (h === "www.xiaohongshu.com") path = get(/^\/user\/profile\/[\w]+(?=\/?$)/);
    else if (h === "www.weibo.com" || h === "m.weibo.cn") path = get(/^\/(?:u\/\d+|profile\/\d+)(?=\/?$)/);
    else if (h === "www.tinami.com") path = get(/^\/profile\/\d+(?=\/?$)/);
    else if (h === "seiga.nicovideo.jp") path = get(/^\/user\/illust\/\d+(?=\/?$)/);
    if (!path) return null;
    return url.origin + path;
}

const CAGE_PANEL_POSITION_KEY = "cage-floating-panel-position-v1";
const cageRecentAttachments = new Set();
let cageRecentPanel;
function cagePanelPosition(panel, saved = GM_getValue(CAGE_PANEL_POSITION_KEY, null)) {
    const pin = saved && ["left", "right"].includes(saved.horizontal) && ["top", "bottom"].includes(saved.vertical)
        && Number.isFinite(saved.x) && Number.isFinite(saved.y)
        ? saved : { horizontal: "right", vertical: "bottom", x: 16, y: 18 };
    const margin = (value, space) => Math.max(0, Math.min(value, space));
    Object.assign(panel.style, {left: "auto", right: "auto", top: "auto", bottom: "auto"});
    panel.style[pin.horizontal] = `${margin(pin.x, innerWidth - panel.offsetWidth)}px`;
    panel.style[pin.vertical] = `${margin(pin.y, innerHeight - panel.offsetHeight)}px`;
}
function cagePinForRect(rect, width, height) {
    const right = width - rect.right, bottom = height - rect.bottom;
    return {
        horizontal: rect.left <= right ? "left" : "right",
        vertical: rect.top <= bottom ? "top" : "bottom",
        x: Math.max(0, Math.round(Math.min(rect.left, right))),
        y: Math.max(0, Math.round(Math.min(rect.top, bottom))),
    };
}
function cageMakePanelDraggable(panel, handle) {
    let drag;
    const move = (x, y) => {
        panel.style.right = panel.style.bottom = "auto";
        panel.style.left = `${Math.max(0, Math.min(x, innerWidth - panel.offsetWidth))}px`;
        panel.style.top = `${Math.max(0, Math.min(y, innerHeight - panel.offsetHeight))}px`;
    };
    handle.addEventListener("pointerdown", event => {
        if (!event.isTrusted || event.button !== 0 || !event.isPrimary) return;
        event.preventDefault();
        const rect = panel.getBoundingClientRect();
        drag = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
        handle.setPointerCapture(event.pointerId);
        handle.classList.add("is-dragging");
    });
    handle.addEventListener("pointermove", event => {
        if (drag?.id === event.pointerId) move(event.clientX - drag.x, event.clientY - drag.y);
    });
    const finish = event => {
        if (drag?.id !== event.pointerId) return;
        drag = undefined;
        handle.classList.remove("is-dragging");
        if (event.type === "pointerup") {
            GM_setValue(CAGE_PANEL_POSITION_KEY, cagePinForRect(panel.getBoundingClientRect(), innerWidth, innerHeight));
        }
        cagePanelPosition(panel);
    };
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => handle.addEventListener(type, finish));
    handle.addEventListener("keydown", event => {
        if (!event.isTrusted || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const rect = panel.getBoundingClientRect();
        move(rect.left + (event.key === "ArrowRight" ? 12 : event.key === "ArrowLeft" ? -12 : 0),
             rect.top + (event.key === "ArrowDown" ? 12 : event.key === "ArrowUp" ? -12 : 0));
        GM_setValue(CAGE_PANEL_POSITION_KEY, cagePinForRect(panel.getBoundingClientRect(), innerWidth, innerHeight));
        cagePanelPosition(panel);
    });
}
window.addEventListener("resize", () => { if (cagePagePanel?.isConnected && !cagePagePanel.hidden && !cagePagePanel.querySelector(".is-dragging")) cagePanelPosition(cagePagePanel); });
function cageMountRecentArtists (profileUrl, container) {
    const link = cageUrlCandidates(profileUrl)[0];
    if (!link) return;
    const select = document.createElement("select");
    select.className = "ex-cage-recent-artists";
    select.setAttribute("aria-label", "Add to recent artists");
    select.append(new Option("Add to recent artists", "", true, true));
    select.options[0].disabled = true;
    const status = document.createElement("div");
    status.className = "ex-cage-recent-status";
    status.setAttribute("role", "status");
    container.append(select, status);
    const key = getCageProfileUrlKey(link);
    let owned, working = false, signature = "", updateId = 0;
    let options = new Map();
    const updateControls = () => {
        select.hidden = owned === true;
        select.disabled = working || owned !== false || !options.size;
        container.hidden = container.dataset.dismissed === "true"
            || (container.classList.contains("ex-cage-recent-only") && owned === true);
        if (!container.hidden && !container.querySelector(".is-dragging")) cagePanelPosition(container);
    };
    const panel = {
        key,
        update: async (fresh = false, supplied) => {
            if (!container.isConnected || cageRecentPanel !== panel) return;
            const id = ++updateId;
            if (supplied !== undefined || fresh || owned === undefined) {
                const result = supplied === undefined ? await findCageByUrl(link, fresh) : supplied;
                if (id !== updateId || !container.isConnected || cageRecentPanel !== panel) return;
                owned = result === null ? undefined : result.artist_accounts.length > 0;
            }
            const next = JSON.stringify(cageRecentArtists);
            if (signature !== next || !select.options.length) {
                signature = next;
                options = new Map(cageRecentArtists.map(artist => [artist.id, artist]));
                const placeholder = new Option("Add to recent artists", "", true, true);
                placeholder.disabled = true;
                select.replaceChildren(placeholder, ...[...options.values()].map(artist => new Option(
                    `${artist.name}${artist.accounts ? ` (${artist.accounts})` : ""}${Array.isArray(artist.activity) && artist.activity.length ? ` · ${artist.activity.join(", ")}` : ""}`, artist.id,
                )));
            }
            select.title = owned === undefined ? "Waiting for CAGE connection"
                : !options.size ? "No recently active artists in CAGE" : "Select an artist to add this account immediately";
            updateControls();
        },
    };
    cageRecentPanel = panel;
    updateControls();
    select.addEventListener("change", async event => {
        if (!event.isTrusted || working || select.disabled || container.hidden || cageRecentPanel !== panel) return;
        event.stopPropagation();
        const artist = options.get(select.value);
        select.value = "";
        if (!artist || !cageRecentArtists.some(item => item.id === artist.id && item.name === artist.name)) return;
        if (cageProfileActions.has(key) || cageRecentAttachments.has(key)) {
            status.textContent = "CAGE is already working on this account.";
            return;
        }
        working = true;
        cageRecentAttachments.add(key);
        status.textContent = "Adding account in CAGE…";
        updateControls();
        try {
            const response = await requestCageAction("artist/attach-account", { link, artist_id: artist.id }, 90_000, select, `Add to ${artist.name}`);
            if (response?.ok !== true) throw new Error("CAGE did not confirm the account was added.");
            clearCageCache(`url:${key}`);
            owned = true;
            status.textContent = "";
            cageAnnounceMatch();

        } catch (error) {
            status.textContent = `${error.message} Check CAGE before trying again.`;
            void panel.update(true);
        } finally {
            cageRecentAttachments.delete(key);
            working = false;
            updateControls();
        }
    });
    cageStartSync();
    void panel.update();
}

let cagePagePanel;
function cageShowPagePanel (profileUrl, fresh = false, recentOnly = false) {
    profileUrl = profileUrl ? cageUrlCandidates(profileUrl)[0] : null;
    if (!profileUrl) return;
    if (cagePagePanel?.dataset.url === profileUrl && !fresh) return;
    cagePagePanel?.remove();
    cagePagePanel = document.createElement("div");
    cagePagePanel.className = "ex-cage-page-panel";
    cagePagePanel.dataset.url = profileUrl;
    const header = document.createElement("div");
    header.className = "ex-cage-page-panel-header";
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "ex-cage-panel-drag";
    handle.textContent = "⠿ CAGE";
    handle.title = "Drag to move CAGE, or focus and use arrow keys";
    handle.setAttribute("aria-label", "Move CAGE panel with arrow keys or by dragging");
    const label = document.createElement("span");
    label.title = profileUrl;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "ex-cage-panel-close";
    close.textContent = "×";
    close.title = "Hide CAGE on this page";
    close.setAttribute("aria-label", close.title);
    const current = cagePagePanel;
    close.addEventListener("click", event => {
        if (!event.isTrusted) return;
        current.dataset.dismissed = "true";
        current.hidden = true;
    });
    if (recentOnly) current.classList.add("ex-cage-recent-only");
    header.append(handle, label, close);
    current.append(header);
    document.body.append(current);
    cagePanelPosition(current);
    cageMakePanelDraggable(current, handle);
    void renderCageProfile(label, profileUrl, { ruleName: "CAGE page profile", noticeAnchor: fresh ? handle : undefined }, fresh).then(() => {
        if (current.isConnected && !current.hidden && !handle.classList.contains("is-dragging")) cagePanelPosition(current);
    });
    cageMountRecentArtists(profileUrl, cagePagePanel);
}

function cageWatchPageProfile (inline = false) {
    let href;
    const update = () => {
        if (location.href === href) return;
        href = location.href;
        const profile = inline ? cageInlineProfile(href) : cageGenericProfile(href);
        if (!profile) {
            cagePagePanel?.remove();
            cagePagePanel = null;
            cageRecentPanel = null;
        } else {
            cageShowPagePanel(profile, false, inline);
        }
    };
    update();
    setInterval(update, 800);
}

function cageInitStyles () {
    GM_addStyle(PROGRAM_CSS);
    GM_addStyle(TOOLTIP_CSS);
    GM_addStyle(`
        .ex-cage-page-panel { position:fixed; right:16px; bottom:18px; z-index:2147483000;
            padding:6px 9px; background:#24242b; color:#fff; border:1px solid #777;
            border-radius:8px; box-shadow:0 3px 15px #0006; font:13px system-ui,sans-serif; }
        .ex-cage-page-panel[hidden] { display:none !important; }
        .ex-cage-page-panel { box-sizing:border-box; width:max-content; max-width:calc(100vw - 8px); }
        .ex-cage-page-panel-header { display:flex; align-items:center; gap:6px; min-height:25px; padding-right:24px; }
        .ex-cage-panel-drag, .ex-cage-panel-close { appearance:none; background:none; border:0;
            color:inherit; font:inherit; padding:2px 3px; }
        .ex-cage-panel-drag { cursor:grab; touch-action:none; user-select:none; }
        .ex-cage-panel-drag.is-dragging { cursor:grabbing; }
        .ex-cage-panel-close { position:absolute; top:4px; right:5px; font-size:19px; line-height:20px; cursor:pointer; }
        .ex-cage-recent-artists { display:block; width:100%; max-width:min(310px,80vw); margin:4px 0 2px;
            padding:3px 6px; color:CanvasText; background:Canvas; border:1px solid #777; border-radius:4px; font:inherit; }
        .ex-cage-recent-artists[hidden] { display:none !important; }
        .ex-cage-recent-status { max-width:260px; overflow-wrap:anywhere; }
        .ex-cage-recent-status:not(:empty) { margin-top:4px; }
        .ex-cage-no-match-button[data-cage-state="offline"] { font-size:15px; }
    `);
    const { theme } = chooseBackgroundColorScheme($(document.body));
    $("html").addClass(`tpt-${theme}`);
    debuglog(`set ${theme} theme mode`);
}

function initialize () {
    let styled = false;
    const initStyles = () => {
        if (!styled) { cageInitStyles(); styled = true; }
    };
    GM_registerMenuCommand("CAGE connection settings", () => { initStyles(); showSettings(true); }, "S");
    GM_registerMenuCommand("Check current page in CAGE", () => {
        initStyles();
        const url = cageGenericProfile(location.href) || cageHttpUrl(location.href)?.href;
        cageShowPagePanel(url, true);
    });
    GM_registerMenuCommand("Check a profile URL in CAGE…", () => {
        const value = window.prompt("Enter the profile or creator URL to check in CAGE:", cageGenericProfile(location.href) || "");
        if (!value) return;
        const url = cageHttpUrl(value);
        if (!url) { window.alert("Enter a valid HTTP or HTTPS profile URL."); return; }
        initStyles();
        cageShowPagePanel(url.href, true);
    });
    const host = location.hostname;
    const inline = CAGE_INLINE_HOSTS.has(host) || CAGE_INLINE_SUFFIXES.some(suffix => cageHostIs(host, suffix));
    if (!inline) {
        // Unknown/custom websites stay inert until the user invokes one of the menu commands.
        const autoHosts = /(?:^|\.)(?:tiktok\.com|newgrounds\.com|tumblr\.com|patreon\.com|discord(?:app)?\.com|poipiku\.com|xfolio\.jp|flickr\.com|redgifs\.com|pornhub\.com|xhamster\.com|xvideos\.com|instagram\.com|youtube\.com|pixiv\.me|pixiv\.net|deviantart\.com|twitter\.com|x\.com|mastodon\.(?:social|online|art|world)|mstdn\.jp)$/;
        if (autoHosts.test(host) || /^(?:www\.)?(?:kemono|coomer|nekohouse|pawchive|misskey)\.[a-z]+$/.test(host)) {
            initStyles();
            cageWatchPageProfile();
        }
        return;
    }
    initStyles();

    switch (window.location.host) {
        case "baraag.net":              initializeMastodon();       break;
        case "bsky.app":                initializeBluesky();        break;
        case "ci-en.net":
        case "ci-en.dlsite.com":        initializeCiEn();           break;
        case "www.deviantart.com":      initializeDeviantArt();     break;
        case "fantia.jp":               initializeFantia();         break;
        case "www.hentai-foundry.com":  initializeHentaiFoundry();  break;
        case "misskey.art":
        case "misskey.design":
        case "misskey.io":              initializeMisskey();        break;
        case "nijie.info":              initializeNijie();          break;
        case "pawoo.net":               initializeMastodon();       break;
        case "dic.pixiv.net":
        case "www.pixiv.net":           initializePixiv();          break;
        case "saucenao.com":            initializeSauceNAO();       break;
        case "seiga.nicovideo.jp":      initializeNicoSeiga();      break;
        case "skeb.jp":                 initializeSkeb();           break;
        case "www.tinami.com":          initializeTinami();         break;
        case "reddit.com":
        case "www.reddit.com":          initializeReddit();         break;
        case "twitter.com":
        case "mobile.twitter.com":      initializeTwitter();        break;
        case "tweetdeck.twitter.com":   initializeTweetDeck();      break;
        case "www.weibo.com":           initializeWeibo();          break;
        case "m.weibo.cn":              initializeWeiboMobile();    break;
        case "x.com":                   initializeTwitter();        break;
        case "www.xiaohongshu.com":     initializeXiaohongshu();    break;
        default:
            if (window.location.host.endsWith("artstation.com")) {
                initializeArtStation();
            } else if (window.location.host.endsWith("fanbox.cc")) {
                initializePixivFanbox();
            } else if (window.location.host.endsWith("reddit.com")) {
                initializeReddit();
            } else {
                console.warn("[Cage Helper]: Unsupported domain", window.location.host);
            }
    }
    startFindAndTranslate();
    cageWatchPageProfile(true);

}

//------------------------
// Program execution start
//------------------------

initialize();
/* spell-checker: disable */
// ==UserScript==
// @name         Cage Helper
// @author       Tritium Decay
// @version      4.4.4
// @homepageURL  https://github.com/TritiumDecay/CageHelper
// @updateURL    https://raw.githubusercontent.com/TritiumDecay/CageHelper/main/TheCage.js
// @downloadURL  https://raw.githubusercontent.com/TritiumDecay/CageHelper/main/TheCage.js
// @match        http://*/*
// @match        https://*/*
// @description  Allows you to see the status of The Cage from your browser.
// @match        *://*.artstation.com/*
// @match        *://baraag.net/*
// @match        *://bsky.app/*
// @match        *://ci-en.net/*
// @match        *://ci-en.dlsite.com/*
// @match        *://*.deviantart.com/*
// @match        *://*.fanbox.cc/*
// @match        *://fantia.jp/*
// @match        *://*.hentai-foundry.com/*
// @match        *://misskey.art/*
// @match        *://misskey.design/*
// @match        *://misskey.io/*
// @match        *://nijie.info/*
// @match        *://pawoo.net/*
// @match        *://dic.pixiv.net/*
// @match        *://www.pixiv.net/*
// @match        *://reddit.com/*
// @match        *://*.reddit.com/*
// @match        *://saucenao.com/*
// @match        *://seiga.nicovideo.jp/*
// @match        *://skeb.jp/*
// @match        *://www.tinami.com/*
// @match        *://twitter.com/*
// @match        *://mobile.twitter.com/*
// @match        *://tweetdeck.twitter.com/*
// @match        *://m.weibo.cn/*
// @match        *://www.weibo.com/*
// @match        *://x.com/*
// @match        *://www.xiaohongshu.com/*
// @grant        GM_getResourceText
// @grant        GM_getResourceURL
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @grant        GM_addElement
// @require      https://cdnjs.cloudflare.com/ajax/libs/jquery/3.2.1/jquery.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/psl/1.9.0/psl.min.js
// @require      https://raw.githubusercontent.com/rafaelw/mutation-summary/421110f84178aa9e4098b38df83f727e5aea3d97/src/mutation-summary.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/underscore.js/1.9.1/underscore.js
// @resource     globe_icon https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/svgs/solid/globe.svg
// @resource     sound_icon https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/svgs/solid/volume-high.svg
// @connect      *
// @connect      127.0.0.1
// @connect      localhost
// @connect      raw.githubusercontent.com
// @connect      icons.duckduckgo.com
// @noframes
// ==/UserScript==

/* Portions adapted from Translate Pixiv Tags, distributed under the MIT License.
 * Retain its original copyright and permission notice when redistributing.
 * Upstream notice: https://github.com/evazion/translate-pixiv-tags/blob/master/LICENSE.md
 */

/* spell-checker: enable */
// cSpell:ignoreRegExp [-\.#]\w+

/* globals MutationSummary _ psl */

// @ts-expect-error - it has no exports or import but types are get correctly
/** @typedef {import("./node_modules/mutation-summary/src/mutation-summary")} */

"use strict";

/**
 * @template {string} N, T
 * @typedef {{ name: string, defValue: T, descr: string, type: N }} SettingT
 */
/**
 * @typedef {SettingT<"number", number>
 * | SettingT<"boolean", boolean>
 * | SettingT<"list", string> & { values: Record<string, string> }
 * | SettingT<"text", string>
 * } Setting
*/
/**
 * @template {Setting} S
 * @typedef {S["type"] extends "boolean" ? boolean
 * : S["type"] extends "number" ? number
 * : S["type"] extends "text" ? string
 * : S extends { values: Record<string, string> }
 * ? keyof S["values"] : never
 * } SettingType
 */

/** @satisfies {Setting[]} */
const SETTINGS_SCHEMA = /** @type {const} */([
    {
        name: "artist_name_format",
        defValue: "full",
        descr: "Artist name display format",
        type: "list",
        values: {
            full: "Full Name",
            short: "Short (✓)",
        },
    }, {
        name: "cage_api_url",
        defValue: "http://127.0.0.1:8094",
        descr: "The CAGE API base URL",
        type: "text",
    }, {
        name: "cache_lifetime",
        defValue: 60 * 5,
        descr:
            "How long, in seconds, to cache CAGE lookup results",
        type: "number",
    }, {
        name: "debug",
        defValue: false,
        descr: "Print debug messages in console",
        type: "boolean",
    }, {
        name: "show_background_cage_requests",
        defValue: false,
        descr: "Show notices for automatic CAGE lookups and sync requests",
        type: "boolean",
    },
]);

/** @typedef {typeof SETTINGS_SCHEMA[number]["name"]} SettingsNames */
/**
 * @template {SettingsNames} N
 * @typedef {Extract<typeof SETTINGS_SCHEMA[number], { name: N }>} GetSetting
 */
/**
 * @template {SettingsNames} N
 * @typedef {SettingType<GetSetting<N>>} GetSettingType
 */

const SETTINGS = {
    /**
     * @param {string} settingName
     * @param {any} value
     */
    isValid (settingName, value) {
        const setting = SETTINGS_SCHEMA.find((s) => s.name === settingName);
        if (!setting) {
            console.error(`[Cage Helper]: No setting ${settingName}`);
            return false;
        }
        switch (setting.type) {
            case "number": return Number.isInteger(value) && value > 0;
            case "list": return value in setting.values;
            case "boolean": return typeof value === "boolean";
            case "text": return typeof value === "string" && value.trim().length > 0;
            default:
                // @ts-expect-error - here `type` is `never`
                console.error(`[Cage Helper]: Unsupported type ${setting.type}`);
                return false;
        }
    },
    /**
     * @template {SettingsNames} N
     * @param {N} settingName
     * @returns {GetSettingType<N>}
     */
    get (settingName) {
        const setting = SETTINGS_SCHEMA.find((s) => s.name === settingName);
        if (!setting) {
            console.error(`[Cage Helper]: No setting ${settingName}`);
            return /** @type {never} */ (null);
        }
        const value = GM_getValue(settingName);
        if (value === undefined || !this.isValid(settingName, value)) {
            GM_setValue(settingName, setting.defValue);
            return /** @type {GetSettingType<N>} */(setting.defValue);
        }
        return value;
    },
    /**
     * @template {SettingsNames} N
     * @param {N} settingName
     * @param {GetSettingType<N>} value
     */
    set (settingName, value) {
        const setting = SETTINGS_SCHEMA.find((s) => s.name === settingName);
        if (!setting) {
            console.error(`[Cage Helper]: No setting ${settingName}`);
            return null;
        }
        if (this.isValid(settingName, value)) {
            GM_setValue(settingName, value);
            return true;
        }
        console.warn(`[Cage Helper]: Invalid value ${String(value)} for ${settingName}`);
        return false;
    },
};

/** @typedef {"g"|"s"|"q"|"e"} Rating */

/** The CAGE API base URL */
const CAGE_API_URL = SETTINGS.get("cage_api_url");
/** Whether to print an additional info into the console */
const DEBUG = SETTINGS.get("debug");
const TAG_SELECTOR = ".ex-cage-artist-tag";

/**
 * @typedef {object} TagPosition
 * @prop {($container: JQuery, $elem: JQuery) => void} insertTag Adds the tag  around the container
 * @prop {($container: JQuery) => JQuery} findTag Finds a tag around the container
 * @prop {($elem: JQuery) => JQuery} getTagContainer Get the tag's container
 */

/** @satisfies {Record<string, TagPosition>} */
const TAG_POSITIONS = {
    beforebegin: {
        insertTag: ($container, $elem) => $container.before($elem),
        findTag: ($container) => $container.prevAll(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.next(),
    },
    afterbegin: {
        insertTag: ($container, $elem) => $container.prepend($elem),
        findTag: ($container) => $container.find(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.parent(),
    },
    beforeend: {
        insertTag: ($container, $elem) => $container.append($elem),
        findTag: ($container) => $container.find(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.parent(),
    },
    afterend: {
        insertTag: ($container, $elem) => $container.after($elem),
        findTag: ($container) => $container.nextAll(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.prev(),
    },
    afterParent: {
        insertTag: ($container, $elem) => $container.parent().after($elem),
        findTag: ($container) => $container.parent().nextAll(TAG_SELECTOR),
        getTagContainer: ($elem) => $elem.prev().find("a"),
    },
};

const PROGRAM_CSS = /* CSS */`
:root, .cage-helper-theme-light, .cage-helper-theme-auto {
    --cage-helper-theme-artist: #c00004;
    --cage-helper-theme-cat-0: #0075f8;
    --cage-helper-theme-cat-1: #c00004;
    --cage-helper-theme-cat-3: #a800aa;
    --cage-helper-theme-cat-4: #00ab2c;
    --cage-helper-theme-cat-5: #fd9200;
}
.cage-helper-theme-dark {
    --cage-helper-theme-artist: #ff8a8b;
    --cage-helper-theme-cat-0: #009be6;
    --cage-helper-theme-cat-1: #ff8a8b;
    --cage-helper-theme-cat-3: #c797ff;
    --cage-helper-theme-cat-4: #35c64a;
    --cage-helper-theme-cat-5: #ead084;
}
@media (prefers-color-scheme: dark) {
    .cage-helper-theme-auto {
        --cage-helper-theme-artist: #ff8a8b;
        --cage-helper-theme-cat-0: #009be6;
        --cage-helper-theme-cat-1: #ff8a8b;
        --cage-helper-theme-cat-3: #c797ff;
        --cage-helper-theme-cat-4: #35c64a;
        --cage-helper-theme-cat-5: #ead084;
    }
}

.ex-cage-results-container {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35em;
    margin-left: 0.4em;
    padding: 0;
    border: none;
    background: none;
    vertical-align: middle;
}

.ex-cage-artist-full {
    display: inline-block;
    margin: 0;
}

.ex-cage-artist-name {
    cursor: help;
}

.ex-cage-artist-popup {
    padding: 8px 4px;
    background: rgba(255, 255, 255, 0.6);
    border-radius: 8px;
    display: flex;
    flex-direction: column;
    min-width: 300px;
    box-shadow: none;
    color-scheme: light;
    box-sizing: border-box;
}

.ex-cage-artist-popup-title {
    font-weight: bold;
    margin: 0 0 6px 0;
    font-size: 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    position: relative;
    gap: 6px;
    color: #111;
}

.ex-cage-artist-popup-title-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
    flex-wrap: nowrap;
}

.ex-cage-artist-popup-favourite {
    border: none;
    background: transparent;
    padding: 0;
    margin: 0;
    cursor: pointer;
    color: #888;
    font-size: 12px;
    line-height: 1;
}

.ex-cage-artist-popup-favourite.is-favourite {
    color: #f91880;
}

.ex-cage-artist-popup-favourite:hover {
    transform: scale(1.08);
}

// .ex-cage-artist-favourite-inline {
//     color: #f91880;
//     margin-left: 4px;
//     font-size: 11px;
//     line-height: 1;
// }

.ex-cage-popup-settings-icon {
    position: absolute;
    top: -4px;
    right: -4px;
    cursor: pointer;
    color: #222 !important;
    opacity: 0.7;
    transition: opacity 0.2s;
    font-size: 14px;
    padding: 2px;
    line-height: 1;
    font-family: system-ui, -apple-system, sans-serif;
}

.ex-cage-popup-settings-icon:hover {
    opacity: 1;
}

.ex-cage-artist-popup-category {
    font-weight: normal;
    font-size: 10px;
    opacity: 0.7;
    padding-right: 22px;
        cursor: pointer;
        user-select: none;
    }

    .ex-cage-artist-popup-category:hover {
        opacity: 1;
        text-decoration: underline;
}

    .ex-cage-category-dropdown {
        padding-right: 22px;
    }

.ex-cage-artist-popup ul {
    list-style: none;
    padding: 0;
    margin: 0 0 8px 0;
}

.ex-cage-artist-popup li {
    margin: 4px 0;
    line-height: 1.4;
    display: flex;
    align-items: center;
    gap: 6px;
}

.ex-cage-account-label {
    text-decoration: none;
    font-size: 11px;
    color: inherit;
}

.ex-cage-rip-toggle {
    border: none;
    background: transparent;
    padding: 0 2px;
    margin: 0;
    cursor: pointer;
    font-size: 12px;
    line-height: 1;
    color: inherit;
    font-family: system-ui, -apple-system, sans-serif;
}
.ex-cage-rip-toggle:disabled {
    cursor: default;
    opacity: 0.6;
}
.ex-cage-rip-now {
    border: none;
    background: transparent;
    padding: 0 2px;
    margin: 0;
    cursor: pointer;
    font-size: 11px;
    line-height: 1;
    color: inherit;
    font-family: system-ui, -apple-system, sans-serif;
    margin-left: 6px;
}
.ex-cage-rip-now:disabled {
    cursor: default;
    opacity: 0.6;
}
.ex-cage-artist-popup a:hover {
    text-decoration: underline;
}

.ex-cage-popup-buttons {
    display: flex;
    gap: 4px;
    padding-top: 6px;
}

.ex-cage-popup-button {
    flex: 1;
    padding: 4px 6px;
    border: 1px solid rgba(0, 0, 0, 0.2);
    background: rgba(255, 255, 255, 0.95);
    color: #111 !important;
    border-radius: 4px;
    cursor: pointer;
    font-size: 10px;
    text-align: center;
    transition: background 0.2s;
}

.ex-cage-popup-button-fixed {
    flex: 0 0 24px;
    width: 24px;
    height: 24px;
    padding: 6px;
    font-size: 9px;
    white-space: normal;
    line-height: 1.1;
    font-family: system-ui, -apple-system, sans-serif;
}

.ex-cage-popup-button:hover {
    background: rgba(255, 255, 255, 0.8);
}

.ex-cage-popup-button:active {
    background: rgba(200, 200, 200, 0.5);
}

.ex-cage-unsorted-account {
    display: inline-block;
}

.ex-cage-account-asterisk {
    padding: 0 2px;
    display: inline-block;
    cursor: help;
}

button.ex-cage-account-asterisk.ex-cage-unsorted-plus {
    appearance: none;
    border: 0;
    margin: 0;
    line-height: inherit;
    vertical-align: baseline;
    cursor: pointer;
}

button.ex-cage-account-asterisk.ex-cage-unsorted-plus:disabled {
    cursor: progress;
    opacity: 1;
}

.ex-cage-no-match {
    display: inline-block;
}

.ex-cage-no-match-button {
    display: inline-block;
    width: 18px;
    height: 18px;
    line-height: 18px;
    border-radius: 50%;
    text-align: center;
    cursor: help;
    font-weight: bold;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font-size: 14px;
    transition: opacity 0.2s;
}

    .ex-cage-notice {
        position:fixed; z-index:2147483647; box-sizing:border-box; max-width:min(300px, calc(100vw - 16px));
        padding:6px 9px; background:#24242b; color:#fff; border:1px solid #777; border-radius:8px;
        box-shadow:0 3px 12px #0005; font:12px/1.35 system-ui,sans-serif; text-align:start;
        overflow-wrap:anywhere; pointer-events:none; opacity:1; transition:opacity .2s ease;
    }
    .ex-cage-notice[data-kind="error"] { border-color:#dc8c86; }
    .ex-cage-notice.is-fading { opacity:0; }
    @media (prefers-reduced-motion:reduce) { .ex-cage-notice { transition:none; } }
.ex-cage-no-match-button:hover {
    opacity: 0.8;
}

.ex-cage-no-match-button:active {
    opacity: 0.6;
}

.ex-cage-ui-tip {
    border: none;
    border-radius: 8px;
    box-shadow: none;
    background: transparent;
    padding: 0;
    margin: 0;
}

.ex-cage-artist-name,
.ex-cage-account-asterisk {
    font: inherit;
    font-size: inherit;
    font-weight: normal;
    background: rgba(255, 255, 255, 1);
    border-radius: 8px;
    padding: 0 3px;
    box-shadow: 0 0 0 1px rgb(0, 0, 0);
}

.ex-cage-artist-name::before,
.ex-cage-account-asterisk::before {
    content: "";
    display: inline-block;
    width: 0.85em;
    height: 0.85em;
    margin-right: 0.25em;
    vertical-align: -0.1em;
    background-image: url("data:image/png;base64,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");
    background-size: contain;
    background-repeat: no-repeat;
}

.ex-cage-status-ripping { color: green; }
.ex-cage-status-ripped { color: blue; }
.ex-cage-status-failed { color: #e35749; }
.ex-cage-status-purple { color: #4a0054; }
.ex-cage-status-purple-muted { color: #9465aa; }
.ex-cage-status-grey { color: grey; }
.ex-cage-status-black { color: black; }
.ex-cage-status-red { color: red; }

.ex-cage-artist-ripping { color: green; }
.ex-cage-artist-ripped { color: blue; }
.ex-cage-artist-failed { color: #e35749; }
.ex-cage-artist-purple { color: #4a0054; }
.ex-cage-artist-purple-muted { color: #9465aa; }
.ex-cage-artist-grey { color: grey; }
.ex-cage-artist-black { color: black; }

@media (prefers-color-scheme: dark) {
    .ex-cage-artist-name,
    .ex-cage-account-asterisk {
        background: rgba(255, 255, 255, 0.35);
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.6);
    }

    button.ex-cage-account-asterisk.ex-cage-unsorted-plus {
        background: #fff;
        color: #222;
    }

    .ex-cage-status-ripping { color: #52c41a; }
    .ex-cage-status-ripped { color: #4d9eff; }
    .ex-cage-status-failed { color: #ff9f66; }
    .ex-cage-status-purple { color: #c797ff; }
    .ex-cage-status-purple-muted { color: #b08bd6; }
    .ex-cage-status-grey { color: #888; }
    .ex-cage-status-black { color: #ddd; }
    .ex-cage-status-red { color: #ff7a73; }

    .ex-cage-artist-ripping { color: #52c41a; }
    .ex-cage-artist-ripped { color: #4d9eff; }
    .ex-cage-artist-failed { color: #ff9f66; }
    .ex-cage-artist-purple { color: #c797ff; }
    .ex-cage-artist-purple-muted { color: #b08bd6; }
    .ex-cage-artist-grey { color: #888; }
    .ex-cage-artist-black { color: #ddd; }
}

.ex-cage-artist-tag {
    white-space: nowrap;
}
.ex-cage-artist-tag.inline {
    display: inline-block;
    margin-left: 0.5em;
}
.ex-cage-artist-tag a:not(#id) {
    color: var(--cage-helper-theme-cat-4) !important;
    margin-left: 0.3ch;
    text-decoration: none;
}
.ex-cage-artist-tag::before {
    content: "C";
    display: inline-block;
    font-weight: bold;
    font-size: 0.8em;
    line-height: 0.8em;
    color: var(--cage-helper-theme-cat-4);
    border: 1px solid currentColor;
    border-radius: 2px;
    padding: 0 0.25em;
    vertical-align: middle;
}

#ex-cage-ui-settings, #ex-cage-ui-message {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 3000001;
}
`;

const TOOLTIP_CSS = /* CSS */`
.loading-data, .loading-data a {
    cursor: wait;
}
#ex-cage-ui-tips {
    pointer-events: none;
}
#ex-cage-ui-tips > * {
    pointer-events: all;
    z-index: 3000000;
}

.ex-cage-ui-tip {
    position: absolute;
    --bc: #E2E2E2;
    background: var(--bg, white);
    padding: 5px 9px;
    max-width: 622px;
    font-size: 10.5px;
    line-height: 12px;
    box-sizing: initial;
    border: 1px solid var(--bc);
    text-align: left;
    color: #454545;
}
.ex-cage-ui-tip.tip-dark {
    --bc: #303030;
    color: #f3f3f3;
}
.ex-cage-ui-tip .arrow {
    position: absolute;
    bottom: -8px;
    border-left: 3px solid transparent;
    border-right: 3px solid transparent;
    border-top: 8px solid var(--bg);
    filter: drop-shadow(1px 1px var(--bc)) drop-shadow(-1px 1px var(--bc));
}
.ex-cage-ui-tip[data-placement=bottom] .arrow {
    bottom: auto;
    top: -8px;
    border-top: none;
    border-bottom: 8px solid var(--bg);
    filter: drop-shadow(1px -1px var(--bc)) drop-shadow(-1px -1px var(--bc));
}
`;

/** @typedef {{tooltip: HTMLElement, content: HTMLElement, target: HTMLElement}} TooltipInstance */
/**
 * @callback TooltipConstructor
 * @param {HTMLElement} target Element triggering the tooltip
 * @param {(tip: TooltipInstance) => void} contentProvider Tooltip content setter
 * @returns {void}
 */

/** @type {TooltipConstructor} */
const addTooltip = (target, contentProvider, { preferAbove = false } = {}) => {
    let timer, tooltip, controller;
    const cancel = () => clearTimeout(timer);
    const hide = () => {
        cancel();
        controller?.abort();
        tooltip?.remove();
        tooltip = undefined;
    };
    const scheduleHide = () => { cancel(); timer = setTimeout(hide, 250); };
    const show = () => {
        if (tooltip || !target.isConnected) return;
        const element = document.createElement("div");
        tooltip = element;
        element.className = "ex-cage-ui-tip";
        element.style.cssText = "position:fixed;z-index:3000000;max-width:calc(100vw - 12px);";
        const content = document.createElement("div");
        element.append(content);
        document.body.append(element);
        controller = new AbortController();
        const opts = {signal: controller.signal};
        const place = () => {
            if (!target.isConnected) { hide(); return; }
            const rect = target.getBoundingClientRect();
            if (rect.bottom < 0 || rect.top > innerHeight) { hide(); return; }
            const box = element.getBoundingClientRect();
            const roomAbove = rect.top - 8;
            const roomBelow = innerHeight - rect.bottom - 8;
            const above = preferAbove
                ? box.height <= roomAbove || (box.height > roomBelow && roomAbove > roomBelow)
                : rect.bottom + box.height + 4 > innerHeight && rect.top > innerHeight - rect.bottom;
            element.style.left = `${Math.max(6, Math.min(rect.left, innerWidth - box.width - 6))}px`;
            element.style.top = `${Math.max(4, above ? rect.top - box.height - 4 : rect.bottom + 4)}px`;
        };
        element.addEventListener("pointerenter", cancel, opts);
        element.addEventListener("pointerleave", scheduleHide, opts);
        element.addEventListener("focusin", cancel, opts);
        element.addEventListener("focusout", e => { if (!element.contains(e.relatedTarget)) scheduleHide(); }, opts);
        window.addEventListener("scroll", place, { ...opts, capture: true });
        window.addEventListener("resize", place, opts);
        window.addEventListener("keydown", e => { if (e.key === "Escape") hide(); }, opts);
        const observer = new ResizeObserver(place);
        observer.observe(content);
        controller.signal.addEventListener("abort", () => observer.disconnect(), { once: true });
        try {
            Promise.resolve(contentProvider({tooltip: element, content, target, hide}))
                .then(() => { if (tooltip === element) place(); }).catch(error => { console.warn("[Cage Helper] Tooltip failed", error); hide(); });
            place();
        } catch (error) { console.warn("[Cage Helper] Tooltip failed", error); hide(); }
    };
    const scheduleShow = () => { cancel(); if (!tooltip) timer = setTimeout(show, 500); };
    target.addEventListener("pointerenter", scheduleShow);
    target.addEventListener("pointerleave", scheduleHide);
    target.addEventListener("focus", scheduleShow);
    target.addEventListener("blur", e => { if (!tooltip?.contains(e.relatedTarget)) scheduleHide(); });
};
const debuglog = DEBUG ? console.log.bind(console, "[Cage Helper]:") : () => {};

/** @param {object[]} args */
function memoizeKey (...args) {
    const paramHash = Object.fromEntries(args.entries());
    return $.param(paramHash);
}

/**
 * Tag function for template literals to remove newlines and leading spaces
 * @param {TemplateStringsArray} strings
 * @param {(string|number)[]} values
 */
function noIndents (strings, ...values) {
    // Remove all spaces before/after a tag and leave one in other cases
    const compactStrings = strings.map((str) => (
        str.replaceAll(
            /(>)?\n *(<)?/g,
            (s, lt, gt) => (lt && gt ? lt + gt : ((lt || gt) ?? " ")),
        )
    ));

    const res = Array.from({ length: values.length * 2 + 1 });
    // eslint-disable-next-line unicorn/no-for-loop
    for (let i = 0; i < values.length; i++) {
        res[i * 2] = compactStrings[i];
        res[i * 2 + 1] = values[i];
    }
    res[res.length - 1] = compactStrings.at(-1);

    return res.join("");
}

/** @type {(string: string, regex: RegExp) => RegExpMatchArray|null} */
const matchMemoized = _.memoize((string, regex) => string.match(regex), memoizeKey);

/**
 * For safe ways to use regexp in a single line of code
 * @param {string} string
 * @param {RegExp} regex
 * @param {number} [group=0]
 * @param {string} [defaultValue=""]
 */
function safeMatchMemoized (string, regex, group = 0, defaultValue = "") {
    const match = matchMemoized(string ?? "", regex);
    if (match) {
        return match[group];
    }
    return defaultValue;
}

/** @param {string} string */
function capitalize (string) {
    return string.charAt(0).toUpperCase() + string.slice(1).toLowerCase();
}

/**
 * @param {string} s1
 * @param {string} s2
 */
function naturalCompare (s1, s2) {
    const parts1 = s1.split(/(\d+)/);
    const parts2 = s2.split(/(\d+)/);

    for (let i = 0; i < Math.min(parts1.length, parts2.length); i++) {
        const elem1 = Number.parseInt(parts1[i], 10) || parts1[i];
        const elem2 = Number.parseInt(parts2[i], 10) || parts2[i];

        // eslint-disable-next-line no-continue
        if (elem1 === elem2) continue;

        if (typeof elem1 === "number" && typeof elem2 === "number") {
            return elem1 - elem2;
        }

        return elem1.toString().localeCompare(elem2.toString());
    }

    return parts1.length - parts2.length;
}

/* spell-checker: disable */
const SITE_ORDER = [
    "Pixiv",
    "Twitter",
    "Anifty",
    "ArtStation",
    "Baraag",
    "Bilibili",
    "BCY",
    "Booth",
    "Deviant Art",
    "Fantia",
    "Foundation",
    "Furaffinity",
    "Hentai Foundry",
    "Lofter",
    "Newgrounds",
    "Nico Seiga",
    "Nijie",
    "Pawoo",
    "Fanbox",
    "Pixiv Sketch",
    "Plurk",
    "Reddit",
    "Arca.live",
    "DC Inside",
    "Skeb",
    "Tinami",
    "Tumblr",
    "Weibo",
    "Misskey.io",
    "Misskey.art",
    "Misskey.design",
    "Xfolio",
    "Ask.fm",
    "Facebook",
    "FC2",
    "Gumroad",
    "Instagram",
    "Ko-fi",
    "Livedoor",
    "Mihuashi",
    "Mixi.jp",
    "Patreon",
    "Piapro.jp",
    "Picarto",
    "Privatter",
    "Sakura.ne.jp",
    "Stickam",
    "Twitch",
    "Youtube",
    "Amazon",
    "Circle.ms",
    "DLSite",
    "Doujinshi.org",
    "Erogamescape",
    "Mangaupdates",
    "Melonbooks",
    "Toranoana",
    "Wikipedia",
];

const SITE_RULES = [

    // Fanbox, Pixiv Sketch, Booth must be before Pixiv
    { name: "Fanbox", domain: "fanbox.cc" },
    { name: "Fanbox", domain: "pixiv.net", pathname: "/fanbox/" },
    { name: "Pixiv Sketch", hostname: "sketch.pixiv.net" },
    { name: "Booth", domain: "booth.pm" },
    { name: "Pixiv", domain: "pixiv.net" },
    { name: "Pixiv", domain: "pixiv.me" },
    { name: "Pixiv", domain: "pixiv.cc" },

    // TwitPic must be before twitter
    { name: "TwitPic", hostname: "twitpic.com" },
    { name: "Twitter", domain: "twitter.com" },
    { name: "Twitter", domain: "t.co" },

    { name: "About Me", domain: "about.me" },
    { name: "Arca.live", domain: "arca.live" },
    { name: "ArtStation", domain: "artstation.com" },
    { name: "ArtStreet", domain: "medibang.com" },
    { name: "BCY", domain: "bcy.net" },
    { name: "Blogger", tld: "blogspot.com" },
    { name: "Blogger", tld: "blogspot.ca" },
    { name: "Blogger", tld: "blogspot.de" },
    { name: "Blogger", tld: "blogspot.jp" },
    { name: "Blogger", tld: "blogspot.kr" },
    { name: "Blogger", tld: "blogspot.tw" },
    { name: "Bluesky", domain: "bsky.app" },
    { name: "Carrd", tld: "carrd.co" },
    { name: "Carrd", tld: "crd.co" },
    { name: "Ci-En", domain: "ci-en.net" },
    { name: "Deviant Art", domain: "deviantart.com" },
    { name: "Deviant Art", domain: "fav.me" },
    { name: "Deviant Art", domain: "sta.sh" },
    { name: "Discord", domain: "discordapp.com" },
    { name: "e621", domain: "e621.net" },
    { name: "Fandom", domain: "wikia.com" },
    { name: "FC2", domain: "fc2blog.net" },
    { name: "FC2", domain: "fc2blog.us" },
    { name: "Galleria", domain: "emotionflow.com" },
    { name: "Rule34.xxx", domain: "rule34.xxx" },
    { name: "Gumroad", domain: "gum.co" },
    { name: "Hentai Foundry", domain: "hentai-foundry.com" },
    { name: "Ko-fi", domain: "ko-fi.com" },
    { name: "Lofter", domain: "127.net" },
    { name: "Misskey.io", domain: "misskey.io" },
    { name: "Misskey.art", domain: "misskey.art" },
    { name: "Misskey.design", domain: "misskey.design" },
    { name: "Miyoushe", domain: "mihoyo.com" },
    { name: "Yande.re", domain: "yande.re" },
    { name: "Adobe Portfolio", domain: "myportfolio.com" },
    { name: "Naver Blog", hostname: "blog.naver.com" },
    { name: "Naver Post", hostname: "cafe.naver.com" },
    { name: "Naver Cafe", hostname: "post.naver.com" },
    { name: "Nico Seiga", domain: "nicovideo.jp" },
    { name: "Nico Seiga", domain: "nico.ms" },
    { name: "OpenSea", domain: "opensea.io" },
    { name: "Piapro.jp", domain: "piapro.jp" },
    { name: "Pornhub", domain: "pornhub.com" },
    { name: "Reddit", domain: "redd.it" },
    { name: "XHamster", domain: "xhamster.com" },
    { name: "XHamster", domain: "xhcdn.com" },
    { name: "Toyhouse", domain: "toyhou.se" },
    { name: "Weibo", domain: "sinaimg.cn" },

    { name: "7-Eleven MyShip", hostname: "myship.7-11.com.tw" },
    { name: "AllMyLinks", domain: "allmylinks.com" },
    { name: "Anime News Network", domain: "animenewsnetwork.com" },
    { name: "Amino", domain: "aminoapps.com" },
    { name: "AniList", domain: "anilist.co" },
    { name: "Apple Music", hostname: "music.apple.com" },
    { name: "Archive of Our Own", domain: "archiveofourown.org" },
    { name: "Art Fight", domain: "artfight.net" },
    { name: "Artists&Clients", domain: "artistsnclients.com" },
    { name: "Ask.fm", domain: "ask.fm" },
    { name: "Bahamut", domain: "gamer.com.tw" },
    { name: "BASE", domain: "theshop.jp" },
    { name: "Big Cartel", domain: "bigcartel.com" },
    { name: "Buy Me a Coffee", domain: "buymeacoffee.com" },
    { name: "Cash App", domain: "cash.app" },
    { name: "Circle.ms", domain: "circle.ms" },
    { name: "Clibo", domain: "cli-bo.com" },
    { name: "Colors Live", domain: "colorslive.com" },
    { name: "Comic Vine", hostname: "comicvine.gamespot.com" },
    { name: "Curious Cat", domain: "curiouscat.live" },
    { name: "Curious Cat", domain: "curiouscat.me" },
    { name: "Curious Cat", domain: "curiouscat.qa" },
    { name: "DLSite", domain: "dlsite.com" },
    { name: "DLSite", domain: "dlsite.net" },
    { name: "DLSite", domain: "dlsite.jp" },
    { name: "DC Inside", domain: "dcinside.com" },
    { name: "Direct.me", domain: "direct.me" },
    { name: "Doujinshi.org", domain: "doujinshi.org" },
    { name: "Doujinshi.org", hostname: "doujinshi.mugimugi.org" },
    { name: "E-Hentai", domain: "e-hentai.org" },
    { name: "E-Hentai", domain: "exhentai.org" },
    { name: "Eth.co", domain: "eth.co" },
    { name: "Excite Blog", domain: "exblog.jp" },
    { name: "Facebook", domain: "fbcdn.net" },
    { name: "FanFiction.Net", domain: "fanfiction.net" },
    { name: "Final Fantasy XIV", domain: "finalfantasyxiv.com" },
    { name: "GameFAQs", hostname: "gamefaqs.gamespot.com" },
    { name: "Gank", domain: "ganknow.com" },
    { name: "GitHub", domain: "github.com" },
    { name: "Gunsta", domain: "gumpla.jp" },
    { name: "Hatena Blog", domain: "hatenablog.com" },
    { name: "Hatena Blog", domain: "hatenablog.jp" },
    { name: "Hatena Blog", domain: "hateblo.jp" },
    { name: "Hatena Blog", domain: "st-hatena.com" },
    { name: "HoYoLAB", domain: "hoyolab.com" },
    { name: "html.co.jp", domain: "html.co.jp" },
    { name: "Image Comics", domain: "imagecomics.com" },
    { name: "Instabio", domain: "linkbio.co" },
    { name: "Itch.io", domain: "itch.io" },
    { name: "League of Comic Geeks", domain: "leagueofcomicgeeks.com" },
    { name: "LinkedIn", domain: "linkedin.com" },
    { name: "Linktree", domain: "linktr.ee" },
    { name: "Livedoor", hostname: "livedoor.blogimg.jp" },
    { name: "Livedoor", domain: "blog.jp" },
    { name: "Livedoor", domain: "diary.to" },
    { name: "Livedoor", domain: "doorblog.jp" },
    { name: "Livedoor", domain: "dreamlog.jp" },
    { name: "Livedoor", domain: "gger.jp" },
    { name: "Livedoor", domain: "ldblog.jp" },
    { name: "Livedoor", domain: "officialblog.jp" },
    { name: "Livedoor", domain: "publog.jp" },
    { name: "Livedoor", domain: "weblog.to" },
    { name: "Livedoor", domain: "xxxblog.jp" },
    { name: "Lit.link", domain: "lit.link" },
    { name: "Kirby's Comic Art", domain: "kirbyscomicart.com" },
    { name: "Kiru Made", domain: "kirumade.com" },
    { name: "Kemono Party", domain: "kemono.party" },
    { name: "Last.fm", domain: "last.fm" },
    { name: "Manga Library Z", domain: "mangaz.com" },
    { name: "Mangano", domain: "manga-no.com" },
    { name: "MarppleShop", domain: "marpple.shop" },
    { name: "Mastodon", domain: "mstdn.jp" },
    { name: "Milkshake", domain: "msha.ke" },
    { name: "MyAnimeList", domain: "myanimelist.net" },
    { name: "MyFigureCollection", domain: "myfigurecollection.net" },
    { name: "Mixi.jp", domain: "mixi.jp" },
    { name: "OCN", domain: "ocn.ne.jp" },
    { name: "OnlyFans", domain: "onlyfans.com" },
    { name: "Ou Xiang Xie Zhen", domain: "ouxiangxiezhen.com" },
    { name: "PayPal", domain: "paypal.com" },
    { name: "PayPal", domain: "paypal.me" },
    { name: "Pixel Joint", domain: "pixeljoint.com" },
    { name: "Planet Minecraft", domain: "planetminecraft.com" },
    { name: "Pronouns.page", domain: "pronouns.page" },
    { name: "Pronouny.xyz", domain: "pronouny.xyz" },
    { name: "Joyreactor", domain: "reactor.cc" },
    { name: "Jump Rookie!", hostname: "rookie.shonenjump.com" },
    { name: "RedGIFs", domain: "redgifs.com" },
    { name: "Sakura.ne.jp", domain: "sakura.ne.jp" },
    { name: "Sankaku Complex", domain: "sankakucomplex.com" },
    { name: "Scratch", hostname: "scratch.mit.edu" },
    { name: "Secret Drawing Box", hostname: "drawme.share-on.me" },
    { name: "Sheezy.art", domain: "sheezy.art" },
    { name: "Solo.to", domain: "solo.to" },
    { name: "SoundCloud", domain: "soundcloud.com" },
    { name: "Square", domain: "squareup.com" },
    { name: "Steam", domain: "steamcommunity.com" },
    { name: "SubscribeStar", domain: "subscribestar.adult" },
    { name: "SubscribeStar", domain: "subscribestar.com" },
    { name: "SuperRare", domain: "superrare.com" },
    { name: "Taiwan Doujinshi Center", domain: "doujin.com.tw" },
    { name: "TeePublic", domain: "teepublic.com" },
    { name: "Telegram", domain: "t.me" },
    { name: "TensorArt", domain: "tensor.art" },
    { name: "The Interviews", domain: "theinterviews.jp" },
    { name: "Toyhouse", domain: "toyhou.se" },
    { name: "tsunagu.cloud", domain: "tsunagu.cloud" },
    { name: "Vimeo", domain: "livestream.com" },
    { name: "Weebly", domain: "weeblysite.com" },
    { name: "Willow", domain: "wlo.link" },
    { name: "Wix", domain: "wixsite.com" },
    { name: "WordPress", domain: "wordpress.com" },
    { name: "Youtube", domain: "youtu.be" },

    // Known sites without specific rules

    { name: "4chan" },
    { name: "Afdian" },
    { name: "Aibooru" },
    { name: "Amazon" },
    { name: "Ameblo" },
    { name: "Anifty" },
    { name: "Animexx" },
    { name: "Artfol" },
    { name: "Artistree" },
    { name: "Aryion" },
    { name: "Atwiki" },
    { name: "Baidu" },
    { name: "Bandcamp" },
    { name: "Baraag" },
    { name: "Beacons" },
    { name: "Behance" },
    { name: "Biglobe" },
    { name: "Bilibili" },
    { name: "Booklive" },
    { name: "Boosty" },
    { name: "Cafe24" },
    { name: "Carbonmade" },
    { name: "Catbox" },
    { name: "Charasuji" },
    { name: "Chongya" },
    { name: "Civitai" },
    { name: "Class101" },
    { name: "Clip-studio" },
    { name: "Coconala" },
    { name: "Cohost" },
    { name: "Commishes" },
    { name: "Creatorlink" },
    { name: "Crepu" },
    { name: "Cubebrush" },
    { name: "Dc" },
    { name: "Dmm" },
    { name: "Dotpict" },
    { name: "Douyin" },
    { name: "Drawcrowd" },
    { name: "Drum" },
    { name: "Enty" },
    { name: "Erogamescape" },
    { name: "Etsy" },
    { name: "Famiport" },
    { name: "Fansly" },
    { name: "Fantia" },
    { name: "Fiverr" },
    { name: "Flavors" },
    { name: "Flickr" },
    { name: "Foriio" },
    { name: "Foundation" },
    { name: "Furaffinity" },
    { name: "Fusetter" },
    { name: "Gelbooru" },
    { name: "Geocities" },
    { name: "Giftee" },
    { name: "Goo" },
    { name: "Google" },
    { name: "Grafolio" },
    { name: "Hatena" },
    { name: "Hitomi" },
    { name: "Huaban" },
    { name: "Imagis" },
    { name: "Imgur" },
    { name: "Infoseek" },
    { name: "Inkbunny" },
    { name: "Inprnt" },
    { name: "Instagram" },
    { name: "Itaku" },
    { name: "Iwara" },
    { name: "Jimdo" },
    { name: "Kakao" },
    { name: "Kickstarter" },
    { name: "Konachan" },
    { name: "Letterboxd" },
    { name: "Line" },
    { name: "Listography" },
    { name: "Luscious" },
    { name: "Lynkfire" },
    { name: "M-pe" },
    { name: "Makersplace" },
    { name: "Manba" },
    { name: "Mangaupdates" },
    { name: "Marshmallow-qa" },
    { name: "Marvel" },
    { name: "Mblg" },
    { name: "Mega" },
    { name: "Melonbooks" },
    { name: "Mihoyo" },
    { name: "Mihuashi" },
    { name: "Mobygames" },
    { name: "Monappy" },
    { name: "Mottohomete" },
    { name: "Neocities" },
    { name: "Newgrounds" },
    { name: "Nijie" },
    { name: "Nizima" },
    { name: "Note" },
    { name: "Notion" },
    { name: "Objkt" },
    { name: "Odaibako" },
    { name: "Ofuse" },
    { name: "Onaco" },
    { name: "Overdoll" },
    { name: "Partme" },
    { name: "Patreon" },
    { name: "Pawoo" },
    { name: "Peing" },
    { name: "Photozou" },
    { name: "Picarto" },
    { name: "Picdig" },
    { name: "Picrew" },
    { name: "Piczel" },
    { name: "Pillowfort" },
    { name: "Pinterest" },
    { name: "Pixellent" },
    { name: "Pixiv-comic" },
    { name: "Plurk" },
    { name: "Poipiku" },
    { name: "Pornhub" },
    { name: "Portfoliobox" },
    { name: "Postype" },
    { name: "Potofu" },
    { name: "Privatter" },
    { name: "Profcard" },
    { name: "Recomet" },
    { name: "Redbubble" },
    { name: "Rentry" },
    { name: "Retrospring" },
    { name: "Roblox" },
    { name: "Rule34.us" },
    { name: "Safebooru" },
    { name: "Shopee" },
    { name: "Skeb" },
    { name: "Sketchfab" },
    { name: "Sketchmob" },
    { name: "Skima" },
    { name: "Society6" },
    { name: "Spinspin" },
    { name: "Spotify" },
    { name: "Stickam" },
    { name: "Storenvy" },
    { name: "Streamlabs" },
    { name: "Suzuri" },
    { name: "Taittsuu" },
    { name: "Taobao" },
    { name: "Tapas" },
    { name: "Taplink" },
    { name: "Tbib" },
    { name: "Tellonym" },
    { name: "Threadless" },
    { name: "Threads" },
    { name: "Throne" },
    { name: "Tictail" },
    { name: "Tiktok" },
    { name: "Tinami" },
    { name: "Tistory" },
    { name: "Togetter" },
    { name: "Toranoana" },
    { name: "Trakteer" },
    { name: "Trello" },
    { name: "Tumblr" },
    { name: "Twipple" },
    { name: "Twitcasting" },
    { name: "Twitch" },
    { name: "Twpf" },
    { name: "Ustream" },
    { name: "Venmo" },
    { name: "Vgen" },
    { name: "Vk" },
    { name: "Wavebox" },
    { name: "Weasyl" },
    { name: "Webmshare" },
    { name: "Webtoons" },
    { name: "Wikipedia" },
    { name: "Xfolio" },
    { name: "Xiaohongshu" },
    { name: "Yahoo" },
    { name: "Yfrog" },
    { name: "Zerochan" },
];
/* spell-checker: enable */

/** @param {string} siteName */
function getSitePriority (siteName) {
    const priority = SITE_ORDER.indexOf(siteName);
    return priority < 0 ? 1000 : priority;
}

/** @param {string} siteUrl */
function getSiteName (siteUrl) {
    const { hostname, pathname } = new URL(siteUrl);
    const { domain, sld, tld } = /** @type {import("psl").ParsedDomain} */ (psl.parse(hostname));

    const match = SITE_RULES.find(
        (rule) => (rule.hostname || rule.domain || rule.tld || rule.pathname)
            && (!rule.hostname || rule.hostname === hostname)
            && (!rule.domain || rule.domain === domain)
            && (!rule.tld || rule.tld === tld)
            && (!rule.pathname || pathname.includes(rule.pathname)),
    );

    return match ? match.name : capitalize(sld || tld || hostname);
}

/** @param {string} siteUrl */
function getSiteDisplayDomain (siteUrl) {
    const { hostname } = new URL(siteUrl);
    const { domain, tld } = /** @type {import("psl").ParsedDomain} */ (psl.parse(hostname));
    return domain || tld || hostname;
}

/**
 * Checks whether the url is normalized and optionally normalizes
 * @typedef {object} UrlNormalizer
 * @prop {false} [valid] Mark all domain's urls as requiring normalization
 * @prop {RegExp} [path] Test for normalized url path
 * @prop {RegExp} [params] Test for normalized url search params
 * @prop {(url:URL) => string} [normalize] Url normalizer
 */

/**
 * Normalizes URLs for profile matching
 * @param {string} targetUrl
 * @param {Record<string, UrlNormalizer>} normalizers
 * @param {number} [depth]
 * @returns {{ url:string, error:string }}
 */
function normalizeURL (targetUrl, normalizers, depth = 0) {
    if (depth > 10) {
        return {
            url: targetUrl,
            error: `Recursive URL normalization: ${targetUrl}`,
        };
    }
    const url = new URL(targetUrl);
    if (url.protocol !== "https:") url.protocol = "https:";
    let host = url.hostname;
    if (!(host in normalizers)) {
        host = ".".concat(host.split(".").slice(-2).join("."));
    }
    if (!(host in normalizers)) {
        return {
            url: targetUrl,
            error: `Unsupported domain: ${host}`,
        };
    }

    const {
        valid, path, params, normalize,
    } = normalizers[host];
    if (valid === false || path && !path.test(url.pathname) || params && !params.test(url.search)) {
        if (!normalize) {
            return {
                url: targetUrl,
                error: `Normalization isn't implemented: ${targetUrl}`,
            };
        }
        // Normalize and validate the url without infinite loop
        const normalizedUrl = normalize(url);
        if (normalizedUrl === targetUrl) {
            return {
                url: normalizedUrl,
                error: `URL normalized to itself: ${targetUrl}`.trim(),
            };
        }
        return normalizeURL(normalizedUrl, normalizers, depth + 1);
    }
    let normalizedUrl = url.toString();
    if (normalizedUrl.endsWith("/")) normalizedUrl = normalizedUrl.slice(0, -1);
    return {
        url: normalizedUrl,
        error: "",
    };
}

/** @type {Record<string, UrlNormalizer>} */
const NORMALIZE_PROFILE_URL = {
    ".artstation.com": {
        path: /^\/[\w-]+$/,
        normalize (url) {
            const username = safeMatchMemoized(url.hostname, /([\w-]+)\.artstation\.com/, 1);
            return `https://www.artstation.com/${username}`;
        },
    },
    "baraag.net": {
        path: /^\/@[\w-]+$/,
    },
    "bcy.net": {
        path: /^\/u\/\d+$/,
    },
    "bsky.app": {},
    "ci-en.net": {
        path: /^\/creator\/\d+$/,
    },
    ".deviantart.com": {
        path: /^\/[\w-]+$/,
        normalize (url) {
            const username = safeMatchMemoized(url.hostname, /([\w-]+)\.deviantart\.com/, 1);
            return `https://www.deviantart.com/${username}`;
        },
    },
    ".fanbox.cc": { path: /^\/$/ },
    "fantia.jp": {
        path: /^\/(\w+|fanclubs\/\d+)$/,
    },
    "www.hentai-foundry.com": {
        path: /^\/user\/[\w-]+$/,
        normalize (url) {
            const username = safeMatchMemoized(url.pathname, /\/user\/([\w-]+)(\/profile)?/, 1);
            return `https://www.hentai-foundry.com/user/${username}`;
        },
    },
    "medibang.com": {},
    "misskey.art": {
        path: /^\/@\w+$/,
    },
    "misskey.design": {
        path: /^\/@\w+$/,
    },
    "misskey.io": {
        path: /^\/@\w+$/,
    },
    "seiga.nicovideo.jp": {
        path: /^\/user\/illust\/\d+$/,
    },
    "www.nicovideo.jp": {
        path: /^\/user\/\d+$/,
    },
    "nijie.info": {
        path: /^\/members\.php$/,
        params: /id=\d+/,
    },
    "pawoo.net": {
        path: /^\/@[\w-]+$/,
    },
    "www.reddit.com": {
        path: /^\/(?:user|u)\/[\w-]+\/?$/,
        normalize (url) {
            const username = safeMatchMemoized(url.pathname, /^\/(?:user|u)\/([\w-]+)/, 1);
            return `https://www.reddit.com/user/${username}`;
        },
    },
    ".reddit.com": {
        valid: false,
        normalize (url) {
            const username = safeMatchMemoized(url.pathname, /^\/(?:user|u)\/([\w-]+)/, 1);
            return username
                ? `https://www.reddit.com/user/${username}`
                : `https://www.reddit.com${url.pathname}`;
        },
    },
    "www.pixiv.net": {
        path: /^\/users\/\d+$/,
        normalize (url) {
            const userId = url.pathname === "/member.php"
                ? safeMatchMemoized(url.search, /id=(\d+)/, 1)
                : safeMatchMemoized(url.pathname, /(?:\/en)?\/users\/(\d+)/, 1);
            return `https://www.pixiv.net/users/${userId}`;
        },
    },
    "skeb.jp": {
        path: /^\/@\w+$/,
    },
    "www.tinami.com": {
        path: /^\/creator\/profile\/\d+$/,
    },
    "twitter.com": {
        path: /^\/[\w-]+|\/intent\/user$/,
    },
    "mobile.twitter.com": {
        valid: false,
        normalize (url) {
            return `https://twitter.com${url.pathname}`;
        },
    },
    "www.weibo.com": {
        path: /^\/([pu]\/\d+)|(n\/)/,
    },
    ".weibo.com": {
        valid: false,
        normalize (url) {
            return `https://www.weibo.com${url.pathname}`;
        },
    },
    "x.com": {
        valid: false,
        normalize (url) {
            return `https://twitter.com${url.pathname}`;
        },
    },
    "www.xiaohongshu.com": {
        valid: false,
        normalize (url) {
            return `https://www.xiaohongshu.com${url.pathname}`;
        },
    },
};

/**
 * Normalizes URLs for profile matching
 * @param {string} profileUrl
 * @returns {string}
 */
function normalizeProfileURL (profileUrl) {
    const { url, error } = normalizeURL(profileUrl.toLowerCase(), NORMALIZE_PROFILE_URL);
    if (error) {
        console.error("[Cage Helper]:", error);
    }
    return url;
}

/** @typedef {string|RegExp|[string[]]|[string|string[]|RegExp, string]} RCCond */
/** @template {RCCond} C @typedef {C extends Readonly<[any, string]> ? C[1] : never} RCKey */
// eslint-disable-next-line max-len
/** @template {RCCond} C @typedef {C extends Readonly<[any, string]> ? C[0] extends `*` ? string[] : C[0] extends RegExp ? RegExpMatchArray : string : never} RCProp */
// eslint-disable-next-line max-len
/** @template {RCCond[]} C @typedef {Readonly<{[K in C[number] as RCKey<K>]: RCProp<K>}>} RCMatch */
// eslint-disable-next-line max-len
/** @template C @template M @template R @typedef {[C] | [C, (m:M)=>R] | [C, (m:M)=>boolean, (m:M)=>R]} RCCaseParams */
// eslint-disable-next-line max-len
/** @typedef {<const C extends RCCond[], R extends Record<string, any> = RCMatch<C>> (...args: RCCaseParams<C, RCMatch<C>, R>) => (array:string[])=>R|null} RCCaseFn */
// For some reason contextually typed function fails to infer the R type, so cannot type the fn directly. Probably https://github.com/microsoft/TypeScript/issues/58580
/**
 * A single case for rubyArraySwitch.
 * The first param - pattern of the string array: `Array<pattern|[pattern, name]>` where
 * `pattern` is `"_"` (anything), `"**"` (any number of any items), string or
 * string array (exact match) or RegExp, and `name` is name for the saving the match.
 * The second optional param - extra check for the matching.
 * The last optional param - converter of matched data.
 * @type {RCCaseFn}
 */
// eslint-disable-next-line sonarjs/cognitive-complexity
function rubyArrayCase (checks, fn1, fn2) {
    const afterCheck = fn2 ? fn1 : null;
    const convert = fn2 ?? fn1;
    return (array) => {
        /** @type {any} */
        const matches = {};
        let i = 0;
        // eslint-disable-next-line no-labels, no-restricted-syntax
        mainLoop: for (let j = 0; j < checks.length; j++) {
            const check = checks[j];
            const [pattern, prop] = Array.isArray(check) ? check : [check];
            if (i >= array.length && check !== "**") {
                return null;
            }
            if (pattern instanceof RegExp) {
                const match = pattern.exec(array[i]);
                if (!match) return null;
                if (prop) matches[prop] = match;
            } else if (Array.isArray(pattern)) {
                if (pattern.includes(array[i])) {
                    if (prop) matches[prop] = array[i];
                } else {
                    return null;
                }
            } else {
                switch (pattern) {
                    case "**": {
                        const restChecks = checks.slice(j + 1);
                        for (let ii = array.length; ii > i; ii--) {
                            const res = rubyArrayCase(restChecks)(array.slice(ii));
                            if (res) {
                                if (prop) matches[prop] = array.slice(ii);
                                Object.assign(matches, res);
                                i = array.length - 1;
                                // eslint-disable-next-line no-labels
                                break mainLoop;
                            }
                        }
                        if (prop) matches[prop] = [];
                        break;
                    }
                    case "_":
                        if (prop) matches[prop] = array[i];
                        break;
                    case array[i]:
                        if (prop) matches[prop] = array[i];
                        break;
                    default:
                        return null;
                }
            }
            i += 1;
        }
        if (i < array.length - 1) return null;
        if (afterCheck && !afterCheck(matches)) return null;
        return convert ? convert(matches) : matches;
    };
}

// https://stackoverflow.com/questions/65750673/collapsing-a-discriminated-union-derive-an-umbrella-type-with-all-possible-key
// eslint-disable-next-line max-len
/** @template U @typedef {(U extends any ? (k: U) => void : never) extends ((k: infer I) => void) ? I : never} UnionToIntersection */
/** @template T @typedef {T & { [str: string]: undefined; }} Indexable */
/** @template T @typedef {{ [K in keyof T]: undefined }} UndefinedValues */
/** @template T @typedef {keyof UnionToIntersection<UndefinedValues<T>>} AllUnionKeys */
/** @template T @typedef {{ [K in AllUnionKeys<T> & string]: Indexable<T>[K] }} CollapseUnion */

/**
 * Ruby-like implementation of case-in for arrays
 * @template {Array<(arr: string[]) => any>} C
 * @param {string[]} array - the strings to match
 * @param {C} cases - rubyArrayCase's
 * @returns {Partial<CollapseUnion<Exclude<ReturnType<C[number]>, null>>>}
 */
function rubyArraySwitch (array, ...cases) {
    for (const rubyCase of cases) {
        const res = rubyCase(array);
        if (res !== null) return res;
    }
    // @ts-ignore
    return {};
}

/**
 * Split url into parts
 * @param {URL} url
 */
function splitUrl (url) {
    const pathSegments = url.pathname.split("/").filter(Boolean);
    const {
        subdomain, domain,
    } = /** @type {import("psl").ParsedDomain} */(psl.parse(url.hostname));
    return {
        subdomain: subdomain ?? "",
        domain: domain ?? "",
        pathSegments,
    };
}

/**
 * @satisfies {Record<string, UrlNormalizer["normalize"]>}
 */
const SOURCE_NORMALIZER = {
    deviantArt (url) {
        const { subdomain, domain, pathSegments } = splitUrl(url);
        const { id, filename } = rubyArraySwitch(
            [domain, ...pathSegments],
            rubyArrayCase(["deviantart.net", "**", ["_", "filename"]]),
            rubyArrayCase(["deviantart.com", "download", ["_", "id"], "**"]),
            rubyArrayCase(["deviantart.com", [["deviation", "view"]], ["_", "id"]]),
            rubyArrayCase(
                ["deviantart.com", ["_", "user"], "art", [/^(?:([\w-]+)-)?(\d+)$/i, "reg"]],
                (m) => ({ ...m, id: m.reg[2] }),
            ),
            rubyArrayCase(
                ["deviantart.com", "art", [/^([\w-]+)-(\d+)$/i, "reg"]],
                () => subdomain !== "www",
                (m) => ({ ...m, id: m.reg[2] }),
            ),
            rubyArrayCase(
                ["deviantart.com", [["view.php", "view-full.php"]]],
                () => !!url.searchParams.get("id")?.match(/^\d+$/),
                () => ({ id: url.searchParams.get("id") }),
            ),
        );

        let workId = id ?? 0;
        if (filename) {
            const name = filename.replace(/\.\w+$/, "");
            const regexps = [
                /^.+_by_.+[_-]d([\da-z]+)(?:-\w+)?$/i,
                /^[\da-f]{32}-d([\da-z]+)$/,
                /^d([\da-z]{6})-h{8}(?:-h{4}){3}-h{12}/,
            ];
            for (const reg of regexps) {
                const match = reg.exec(name);
                if (match) {
                    workId = Number.parseInt(match[1], 36);
                    break;
                }
            }
        }

        if (workId) return `https://www.deviantart.com/deviation/${workId}`;
        return url.toString();
    },
    fandom (url) {
        /** @type {Record<string, string|undefined>} */
        const WIKI_NAMES = {
            // "lang/database_name": subdomain
            /* spell-checker: disable */
            "/adventuretimewithfinnandjake": "adventuretime",
            "/age-of-ishtaria": "ishtaria",
            "/atelierseries": "atelier",
            "/b-dapedia": "bdaman",
            "/blackbullet2": "blackbullet",
            "/blacksurvival_gamepedia_en": "blacksurvival",
            "/capcomdatabase": "capcom",
            "/dragalialost_gamepedia_en": "dragalialost",
            "/dragonauttheresonance": "dragonaut",
            "/dungeon-ni-deai-o-motomeru": "danmachi",
            "/dynastywarriors": "koei",
            "/fault-milestone8968": "fault-series",
            "/genjitsushugisha": "genkoku",
            "/gen-impact": "genshin-impact",
            "/gensin-impact": "genshin-impact",
            "/grimm-notes-jp": "grimms-notes-jp",
            "/guilty-gear": "guiltygear",
            "/harvestmoonrunefactory": "therunefactory",
            "/honkaiimpact3_gamepedia_en": "honkaiimpact3",
            "/isekai-maou-to-shoukan-shoujo-dorei-majutstu": "isekai-maou",
            "/kagura": "senrankagura",
            "/langrisser_gamepedia_en": "langrisser",
            "/littlewitch": "little-witch-academia",
            "/madannooutovanadis": "madan",
            "/magiarecord-en": "magireco",
            "/magic-school-lussid": "sid-story",
            "/mahousenseinegima": "negima",
            "/masterofeternity_gamepedia_en": "masterofeternity",
            "/ninehourspersonsdoors": "zeroescape",
            "/onigiri-en": "onigiri",
            "/p__": "hero",
            "/ritualofthenight": "bloodstained",
            "/rockman_x_dive": "rockman-x-dive",
            "/romancingsaga": "saga",
            "/shirocolle": "shiropro",
            "/silent": "silenthill",
            "/strikewitches": "worldwitches",
            "/sword-art-online": "swordartonline",
            "ru/sword-art-online": "sword-art-online",
            "es/sao": "swordartonline",
            "/senkizesshousymphogear": "symphogear",
            "/talesofseries-the-tales-of": "tales-of",
            "/tensei-shitara-slime-datta-ke": "tensura",
            "/the-dreath-mage-who-doesnt-want-a-fourth-time": "death-mage",
            "/to-aru-majutsu-no-index": "toarumajutsunoindex",
            "/utawareru": "utawarerumono",
            "/yorukuni": "nightsofazure",
            "/youkoso-jitsuryoku-shijou-shugi-no-kyoushitsu-e": "you-zitsu",
            "/zoe": "zoneoftheenders",
            /* spell-checker: enable */
        };

        const { pathSegments } = splitUrl(url);

        if (pathSegments[0]?.match(/^__cb\d+$/)) pathSegments.shift();
        const { wikiName, prefix, file } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(
                // unresolvable case
                [[/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/, "imageUuid"], "**"],
            ),
            rubyArrayCase(
                [["_", "wikiName"], "images", /^[\da-f]$/, /^[\da-f]{2}$/, ["_", "file"], "**"],
                (match) => ({
                    ...match,
                    prefix: url.searchParams.get("path-prefix"),
                }),
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                [["_", "wikiName"], ["_", "prefix"], "images", /^[\da-f]$/, /^[\da-f]{2}$/, ["_", "file"], "**"],
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                [["_", "wikiName"], "images", "thumb", /^[\da-f]$/, /^[\da-f]{2}$/, ["_", "file"], "**"],
                (match) => ({
                    ...match,
                    prefix: url.searchParams.get("path-prefix"),
                }),
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                [["_", "wikiName"], ["_", "prefix"], "images", "thumb", /^[\da-f]$/, /^[\da-f]{2}$/, ["_", "file"], "**"],
            ),
        );

        const lang = prefix === "en" || !prefix?.match(/^\w{2,3}(-\w{2,3})?$/) ? "" : prefix;
        const subdomain = WIKI_NAMES[`${lang}/${wikiName}`] ?? wikiName;
        const site = wikiName ? (lang ? `https://${subdomain}.fandom.com/${lang}` : `https://${subdomain}.fandom.com`) : null;
        if (site && file) return `${site}/wiki/File:${file}`;
        return url.toString();
    },
    fantia (url) {
        const { pathSegments } = splitUrl(url);
        const { postId, productId } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["uploads", ["_", "type"], [["file", "image"]], ["_", "id"], [/(\w+_)?([\w-]+\.\w+)/, "ref"]],
                (m) => {
                    switch (m.type) {
                        case "post": return { postId: m.id };
                        case "product": return { productId: m.id };
                        default: return {};
                    }
                },
            ),
            rubyArrayCase(
                ["posts", ["_", "postId"], "album_image"],
                () => url.searchParams.has("query"),
                (m) => m,
            ),
            rubyArrayCase(
                ["posts", [/\d+/, "id"], "**"],
                (m) => ({ postId: m.id[0] }),
            ),
            rubyArrayCase(
                ["products", [/\d+/, "id"], "**"],
                (m) => ({ productId: m.id[0] }),
            ),
        );

        if (postId) return `https://fantia.jp/posts/${postId}`;
        if (productId) return `https://fantia.jp/products/${productId}`;
        return url.toString();
    },
    hentaiFoundry (url) {
        const { subdomain, pathSegments } = splitUrl(url);

        const { workId, username } = rubyArraySwitch(
            [subdomain, ...pathSegments],
            rubyArrayCase(
                ["pictures", "_", ["_", "username"], [/^\d+$/, "workId"], ["_", "filename"]],
                (m) => ({ ...m, workId: m.workId[0] }),
            ),
            rubyArrayCase(
                ["pictures", "_", ["_", "username"], [/^(\d+)\.\w+$/, "filename"]],
                (m) => ({ ...m, workId: m.filename[1] }),
            ),
            rubyArrayCase(
                ["_", "piccies", "user", ["_", "username"], [/^\d+$/, "workId"], "**"],
                (m) => ({ ...m, workId: m.workId[0] }),
            ),
            rubyArrayCase(
                ["_", [/^pic\w*-(\d+)/, "filename"]],
                (m) => ({ workId: m.filename[1] }),
            ),
            rubyArrayCase(
                ["thumbs", "thumb.php"],
                () => url.searchParams.has("pid"),
                () => ({ workId: url.searchParams.get("pid") }),
            ),
        );

        if (username && workId) {
            return `https://www.hentai-foundry.com/pictures/user/${username}/${workId}`;
        }
        if (workId) return `https://www.hentai-foundry.com/pic-${workId}`;
        return url.toString();
    },
    imgur (url) {
        const { pathSegments } = splitUrl(url);
        const { albumId, imageId } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(
                [[/^\w+\.(jpeg|jpg|png|gif|gifv|webp|avif|webm|mp4)$/i, "file"]],
                (m) => ({ imageId: m.file[0].match(/^(\w{7}|\w{5})/)?.[1] }),
            ),
            rubyArrayCase(
                ["download", ["_", "imageId"], "**"],
            ),
            rubyArrayCase(
                [[["gallery", "a"]], ["_", "file"], "**"],
                (m) => ({ albumId: m.file.split("-").at(-1) }),
            ),
            rubyArrayCase(
                ["t", "_", ["_", "albumId"]],
            ),
            rubyArrayCase(
                [[/\w{5,7}$/i, "ending"]],
                (m) => ({ imageId: m.ending[0] }),
            ),
        );

        if (albumId) return `https://imgur.com/a/${albumId}`;
        if (imageId) return `https://imgur.com/${imageId}`;
        return url.toString();
    },
    newGrounds (url) {
        const { pathSegments } = splitUrl(url);
        const { username, title, videoId } = rubyArraySwitch(
            [url.hostname, ...pathSegments],
            rubyArrayCase(
                ["www.newgrounds.com", "art", "view", ["_", "username"], ["_", "title"]],
            ),
            rubyArrayCase(
                ["www.newgrounds.com", "portal", [["view", "video"]], ["_", "videoId"]],
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["art.ngfiles.com", [["medium_views", "images"]], "_", [/^(\d+)_(\d+)_([^_]+)_(.*)\.([\da-f]{32})\.\w+$/, "reg"]],
                () => ({}), // images with hash cannot be resolved
            ),
            rubyArrayCase(
                ["art.ngfiles.com", "images", "_", [/^(\d+)_([^_]+)_(.*)\.\w+$/, "reg"]],
                (m) => ({
                    username: m.reg[2],
                    title: m.reg[3],
                }),
            ),
        );

        if (username && title) {
            return `https://www.newgrounds.com/art/view/${username}/${title}`;
        }
        if (videoId) return `https://www.newgrounds.com/portal/view/${videoId}`;
        return url.toString();
    },
    nijie (url) {
        const { subdomain, domain, pathSegments } = splitUrl(url);
        // eslint-disable-next-line prefer-const
        let { workId, filename } = rubyArraySwitch(
            [domain, ...pathSegments],
            rubyArrayCase(
                ["nijie.info", [["view.php", "view_popup.php"]]],
                () => url.searchParams.has("id"),
                () => ({ workId: url.searchParams.get("id") }),
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["_", /^\d{2}$/, "nijie", /^\d{2}$/, /^\d{2}$/, ["_", "userId"], "illust", ["_", "filename"]],
                () => subdomain.startsWith("pic"),
                (m) => m,
            ),
            rubyArrayCase(
                ["**", "nijie_picture", "**", ["_", "filename"]],
                () => subdomain.startsWith("pic"),
                (m) => m,
            ),
        );

        if (!workId && filename) {
            ({ workId } = rubyArraySwitch(
                filename.replace(/\.\w+$/, "").split("_"),
                rubyArrayCase(
                    [[/^\d+$/, "workId"], /^\d+$/, [/^\d+$/, "userId"], [/^\d{14}$/, "time"]],
                    (m) => m.workId[0] !== "0",
                    (m) => ({ workId: m.workId[0] }),
                ),
                rubyArrayCase(
                    [[/^\d+$/, "workId"], [/^\d+$/, "userId"], [/^\d{14}$/, "time"], /^\d+$/],
                    (m) => ({ workId: m.workId[0] }),
                ),
                rubyArrayCase(
                    [[/^\d+$/, "workId"], /^\d+$/, /^[\da-f]+$/, /^[\da-f]+$/],
                    (m) => m.workId[0] !== "0",
                    (m) => ({ workId: m.workId[0] }),
                ),
            ));
        }

        if (workId) return `https://nijie.info/view.php?id=${workId}`;
        return url.toString();
    },
    patreon (url) {
        const { pathSegments } = splitUrl(url);
        const { postId } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(["_", "patreon-media", "p", "post", ["_", "postId"], "**"]),
        );

        if (postId) return `https://www.patreon.com/posts/${postId}`;
        return url.toString();
    },
    pornhub (url) {
        const viewKey = url.searchParams.get("viewkey")
            || safeMatchMemoized(url.pathname, /^\/embed\/([\w-]+)$/i, 1)
            || safeMatchMemoized(url.pathname, /^\/view_video\.php\/([\w-]+)$/i, 1);

        if (viewKey) {
            return `https://www.pornhub.com/view_video.php?viewkey=${viewKey}`;
        }

        return `https://www.pornhub.com${url.pathname}`;
    },
    pixiv (url) {
        const { subdomain, domain, pathSegments } = splitUrl(url);
        const isImageUrl = url.hostname === "i.pximg.net"
            || url.hostname === "i-f.pximg.net"
            || /^(i\d+|img\d+)\.pixiv\.net$/.test(url.hostname);
        let match = rubyArraySwitch(
            [subdomain, domain, ...pathSegments],
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["**", [["img-original", "img-master", "img-zip-ugoira", "img-inf", "custom-thumb", "novel-cover-original", "novel-cover-master"], "imageType"], "img", ["_", "year"], ["_", "month"], ["_", "day"], ["_", "hour"], ["_", "min"], ["_", "sec"], ["_", "filename"]],
                () => isImageUrl,
                (m) => m,
            ),
            rubyArrayCase(
                ["**", "img", ["_", "username"], ["_", "filename"]],
                () => isImageUrl,
                (m) => m,
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "**", "artwork", ["_", "workId"]],
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "novel", "show.php"],
                () => url.searchParams.has("id"),
                () => ({ novelId: url.searchParams.get("id") }),
            ),
            rubyArrayCase(
                ["embed", "pixiv.net", "novel.php"],
                () => url.searchParams.has("id"),
                () => ({ novelId: url.searchParams.get("id") }),
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "novel", "series", [/^\d+$/, "novelSeriesId"]],
                (m) => ({ novelSeriesId: m.novelSeriesId[0] }),
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "i", ["_", "workId"]],
            ),
            rubyArrayCase(
                ["_", "pixiv.net", "member_illust.php"],
                () => url.searchParams.has("illust_id"),
                () => ({ workId: url.searchParams.get("illust_id") }),
            ),
        );

        if (match.filename) {
            match = {
                ...match,
                ...rubyArraySwitch(
                    match.filename.replace(/\.\w+$/, "").split("_"),
                    rubyArrayCase(
                        [[/^\d+$/, "workId"], /^p\d+$/, "**"],
                        (m) => ({ workId: m.workId[0] }),
                    ),
                    rubyArrayCase(
                        [[/^\d+$/, "workId"], "big", /^p\d+$/],
                        (m) => ({ workId: m.workId[0] }),
                    ),
                    rubyArrayCase(
                        [[/^(?:ci)?(\d+)$/, "novelId"], /^[\da-f]{32}$/, "**"],
                        (m) => ({ novelId: m.novelId[1] }),
                    ),
                    rubyArrayCase(
                        [[/^sci(\d+)$/, "novelSeriesId"], /^[\da-f]{32}$/, "**"],
                        (m) => ({ novelSeriesId: m.novelSeriesId[1] }),
                    ),
                    rubyArrayCase(
                        [[/^\d+$/, "workId"], "**"],
                        (m) => ({ workId: m.workId[0] }),
                    ),
                ),
            };
        }

        if (match.workId) return `https://www.pixiv.net/artworks/${match.workId}`;
        if (match.novelId) return `https://www.pixiv.net/novel/show.php?id=${match.novelId}`;
        if (match.novelSeriesId) return `https://www.pixiv.net/novel/series/${match.novelSeriesId}`;
        return url.toString();
    },
    redgifs (url) {
        const clipId = safeMatchMemoized(url.pathname, /^\/(?:watch|ifr)\/([\w-]+)$/i, 1)
            || safeMatchMemoized(url.pathname, /^\/([\w-]+)$/i, 1);

        if (clipId) return `https://www.redgifs.com/watch/${clipId}`;

        return `https://www.redgifs.com${url.pathname}`;
    },
    weibo (url) {
        const { subdomain, domain, pathSegments } = splitUrl(url);

        const { imgBase62Id, imgLongId, userShortId } = rubyArraySwitch(
            [subdomain, domain, ...pathSegments],
            rubyArrayCase(
                ["tw", "weibo.com", /^\w+$/, [/^\d+$/, "imgLongId"]],
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["_", [["weibo.com", "weibo.cn"]], [/^\d+$/, "userShortId"], [/^\w+$/, "imgBase62Id"]],
            ),
            rubyArrayCase(
                // eslint-disable-next-line max-len
                ["photo", "weibo.com", [/^\d+$/, "userShortId"], "_", "_", "_", [/^\d+$/, "imgLongId"], "**"],
            ),
            rubyArrayCase(
                ["_", [["weibo.com", "weibo.cn"]], "detail", [/^\d+$/, "imgLongId"]],
            ),
            rubyArrayCase(
                ["share.api", "weibo.cn", "share", [/^(\d+),(\d+)/, "img"]],
                (m) => ({ imgLongId: m.img[2] }),
            ),
            rubyArrayCase(
                ["m", "weibo.cn", "status", [/^\w+$/, "imgBase62Id"]],
            ),
        );

        if (imgBase62Id && userShortId) return `https://www.weibo.com/${userShortId}/${imgBase62Id}`;
        if (imgLongId) return `https://m.weibo.cn/detail/${imgLongId}`;
        if (imgBase62Id) return `https://m.weibo.cn/status/${imgBase62Id}`;

        return url.toString();
    },
    xhamster (url) {
        const canonicalPath = safeMatchMemoized(url.pathname, /^\/(?:videos?|movies?)\/[^/?#]+/i, 0)
            || safeMatchMemoized(url.pathname, /^\/videos\/.+-\d+(?:\/)?$/i, 0);

        if (canonicalPath) return `https://xhamster.com${canonicalPath}`;

        return `https://xhamster.com${url.pathname}`;
    },
    zerochan (url) {
        const { pathSegments } = splitUrl(url);
        const { workId } = rubyArraySwitch(
            pathSegments,
            rubyArrayCase(
                [[/^(full|\d+)$/, "size"], /\d{2}/, /\d{2}/, [/(\d+)\.(jpg|png|gif)$/, "file"]],
                (m) => ({ workId: m.file[1] }),
            ),
            rubyArrayCase(
                [[/^(.*?)\.(full|\d+)\.(\d+)\.(jpg|png|gif)$/, "file"]],
                (m) => ({ workId: m.file[3] }),
            ),
            rubyArrayCase(
                ["full", [/^\d+$/, "workId"]],
            ),
            rubyArrayCase(
                [[/^\d+$/, "reg"]],
                (m) => ({ workId: m.reg[0] }),
            ),
        );

        if (workId) return `https://www.zerochan.net/${workId}#full`;

        return url.toString();
    },
};

/**
 * @type {Record<string, UrlNormalizer>}
 */
const NORMALIZE_SOURCE_URL = {
    "art.ngfiles.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.newGrounds,
    },
    "www.deviantart.com": {
        path: /(^\/[\w-_]+\/art\/)|(^\/deviation\/)/,
        normalize: SOURCE_NORMALIZER.deviantArt,
    },
    ".deviantart.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.deviantArt,
    },
    ".deviantart.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.deviantArt,
    },
    "fantia.jp": {
        path: /^\/(posts|products)\/\d+$/,
        normalize: SOURCE_NORMALIZER.fantia,
    },
    ".fantia.jp": {
        valid: false,
        normalize: SOURCE_NORMALIZER.fantia,
    },
    "imgur.com": {
        path: /^(\/a)?\/\w+$/,
        params: /^$/, // no params
        normalize: SOURCE_NORMALIZER.imgur,
    },
    ".imgur.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.imgur,
    },
    ".nijie.info": {
        path: /^\/view\.php$/,
        normalize: SOURCE_NORMALIZER.nijie,
    },
    ".nijie.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.nijie,
    },
    ".nocookie.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.fandom,
    },
    "pictures.hentai-foundry.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.hentaiFoundry,
    },
    "thumbs.hentai-foundry.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.hentaiFoundry,
    },
    ".patreonusercontent.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.patreon,
    },
    "www.pornhub.com": {
        path: /^\/view_video\.php$/,
        params: /^\?viewkey=[\w-]+$/,
        normalize: SOURCE_NORMALIZER.pornhub,
    },
    ".pornhub.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.pornhub,
    },
    "www.pixiv.net": {
        path: /^(\/en)?\/(artworks\/\d+|novel\/show.php|novel\/series\/\d+)$/,
        params: /^(\?id=\d+)?$/,
        normalize: SOURCE_NORMALIZER.pixiv,
    },
    ".pixiv.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.pixiv,
    },
    ".pximg.net": {
        valid: false,
        normalize: SOURCE_NORMALIZER.pixiv,
    },
    "www.redgifs.com": {
        path: /^\/watch\/[\w-]+$/,
        params: /^$/,
        normalize: SOURCE_NORMALIZER.redgifs,
    },
    ".redgifs.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.redgifs,
    },
    ".sinaimg.cn": {
        valid: false,
        normalize: SOURCE_NORMALIZER.weibo,
    },
    ".weibo.cn": {
        path: /^\/(detail\/\d+|status\/\w+)$/,
        normalize: SOURCE_NORMALIZER.weibo,
    },
    "www.weibo.com": {
        path: /^\/\d+\/\w+$/,
        params: /^$/, // no params
        normalize: SOURCE_NORMALIZER.weibo,
    },
    ".weibo.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.weibo,
    },
    ".weibocdn.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.weibo,
    },
    "xhamster.com": {
        path: /^\/(?:videos?|movies?)\/.+/,
        params: /^$/,
        normalize: SOURCE_NORMALIZER.xhamster,
    },
    ".xhamster.com": {
        valid: false,
        normalize: SOURCE_NORMALIZER.xhamster,
    },
    ".zerochan.net": {
        path: /^\/\d+(#full)?$/,
        normalize: SOURCE_NORMALIZER.zerochan,
    },
};

/**
 * Normalizes URLs for profile matching
 * @param {string} sourceUrl
 * @returns {string}
 */
function normalizeSourceURL (sourceUrl) {
    const { url, error } = normalizeURL(sourceUrl, NORMALIZE_SOURCE_URL);
    if (error && !error.startsWith("Unsupported domain:")) {
        console.warn("[Cage Helper]:", error);
    }
    return url;
}

/** @typedef {{artist?:string, account?:string, site?:string, uid?:string, name?:string, aliases?:string[], softlink?:string, hardlink?:string, rip?:boolean, exists?:string|boolean, date?:number, datefailed?:number}} CageAccount */
/** @typedef {{artist_accounts?:CageAccount[], unsorted_accounts?:CageAccount[]}} CageSearchResult */

const cageCache = new Map();

/**
 * @param {string} key
 * @returns {CageSearchResult|null}
 */
function getCageCache (key) {
    const cached = cageCache.get(key);
    if (!cached) return null;
    if (cached.expiresAt < Date.now()) {
        cageCache.delete(key);
        return null;
    }
    return cached.value;
}

/**
 * @param {string} key
 * @param {CageSearchResult} value
 */
function setCageCache (key, value) {
    const ttl = SETTINGS.get("cache_lifetime") * 1000;
    cageCache.set(key, { value, expiresAt: Date.now() + ttl });
}

/**
 * @param {string} key
 */
function clearCageCache (key) {
    cageCache.delete(key);
}

/**
 * @param {Record<string, any>} payload
 * @returns {Promise<any>}
 */
function requestCage (payload, anchor, label) {
    if (!label && SETTINGS.get("show_background_cage_requests") && !document.hidden) {
        anchor = document.querySelector(".ex-cage-page-panel:not([hidden])") || undefined;
        label = payload.endpoint === "/artist/recent" ? "Sync recent artists" : payload.endpoint === "/categories" ? "Load artist categories"
            : payload.names ? `Refresh ${payload.names.length} artist records` : payload.urls ? `Check ${payload.urls.length} profile URLs`
            : payload.name ? `Look up ${payload.name}` : payload.url ? "Look up profile" : "Sync with CAGE";
    }
    if (!label) return sendCageRequest(payload);
    const update = showMessage(`Sending: ${label}`, anchor, "pending", 3600);
    return sendCageRequest(payload).then(result => {
        update(`CAGE replied: ${label}`, "success");
        return result;
    }, error => {
        update(`Not confirmed: ${label}. ${String(error.message || error).slice(0, 120)}`, "error", 4300);
        throw error;
    });
}
function sendCageRequest (payload) {
    const endpoint = payload.endpoint || "/search";
    const method = payload.method || "POST";
    const base = cageHttpUrl(CAGE_API_URL);
    if (!base || base.search || base.hash) return Promise.reject(new Error("Invalid CAGE API URL"));
    const url = `${base.href.replace(/\/+$/, "")}${endpoint}`;

    // Remove endpoint and method from payload before sending
    const { endpoint: _, method: __, ...actualPayload } = payload;

    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method,
            url,
            nocache: method === "GET",
            data: method === "POST" ? JSON.stringify(actualPayload) : undefined,
            headers: { "Content-Type": "application/json" },
            timeout: 10_000,
            onload: (response) => {
                if (response.status >= 200 && response.status < 300) {
                    try {
                        resolve(JSON.parse(response.responseText));
                    } catch (error) {
                        reject(error);
                    }
                } else {
                    reject(new Error(`CAGE request failed: ${response.status} ${response.statusText}`));
                }
            },
            onerror: () => reject(new Error("CAGE request failed: network error")),
            ontimeout: () => reject(new Error("CAGE request failed: timeout")),
            onabort: () => reject(new Error("CAGE request aborted")),
        });
    });
}

/**
 * @param {string} path
 * @param {Record<string, any>} payload
 * @returns {Promise<any>}
 */
const cageActionLabels = {
    "artist/toggle-favourite": p => p.favourite ? "Mark favourite" : "Remove favourite",
    "artist/update-category": p => `Set category: ${p.category}`,
    "artist/creation-category": p => `Set category: ${p.category ?? "None"}`,
    "artist/search-create": () => "Match and Download All",
    "account/search-create": () => "Match and Download All",
    "account/add-unsorted": () => "Download as Unsorted",
    "artist/attach-account": () => "Add to recent artist",
    "artist/refresh-danbooru": () => "Refresh Danbooru",
    "account/convert-to-artist": () => "Convert to artist",
    "account/rip": p => p.rip ? "Enable downloads" : "Disable downloads",
    "account/rip-now": () => "Download now",
    "show-account": () => "Show account in CAGE",
    "show-artist": () => "Show artist in CAGE",
};
async function requestCageAction (path, payload, timeout = 10_000, anchor, label) {
    const action = label || (cageActionLabels[path]?.(payload) ?? path);
    const profile = cageHttpUrl(payload.link || payload.softlink || payload.hardlink || "");
    const target = payload.name || payload.artist_name || payload.uid || (profile ? `${profile.hostname}${profile.pathname}` : "");
    const text = target ? `${action} · ${String(target).slice(0, 100)}` : action;
    const update = showMessage(`Sending: ${text}`, anchor, "pending", 3600);
    try {
        const response = await sendCageAction(path, payload, timeout);
        if (response?.ok === false || response?.error) throw new Error(response?.error || "CAGE rejected the request");
        const writing = !path.startsWith("show-");
        if (writing) {
            let patch;
            if (path === "artist/toggle-favourite" && typeof response?.favourite === "boolean") patch = {name: payload.name, favourite: response.favourite};
            if (path === "artist/update-category" && response?.ok === true) patch = {name: payload.name, category: response.category ?? null};
            cageAnnounceMatch(patch, false);
        }
        const detail = response?.status === "no_new_artist" ? "Existing category unchanged"
            : response?.status === "pending" ? "Saved for the new artist"
            : path === "artist/attach-account" && response?.ok === true ? (response.download_enabled ? "Added and set to download" : "Added; automatic download not enabled")
            : "CAGE accepted";
        update(`${detail}: ${text}`, "success");
        return response;
    } catch (error) {
        update(`Not confirmed: ${text}. ${String(error.message || error).slice(0, 120)}`, "error", 4300);
        throw error;
    }
}
function sendCageAction (path, payload, timeout) {
    const cleanPath = String(path || "").replace(/^\/+/, "");
    const base = cageHttpUrl(CAGE_API_URL);
    if (!base || base.search || base.hash) return Promise.reject(new Error("Invalid CAGE API URL"));
    const url = `${base.href.replace(/\/+$/, "")}/${cleanPath}`;
    return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
            method: "POST",
            url,
            data: JSON.stringify(payload),
            headers: { "Content-Type": "application/json", ...(["artist/attach-account", "artist/creation-category"].includes(cleanPath) ? { "X-Cage-Helper": "1" } : {}) },
            timeout,
            onload: (response) => {
                if (response.status >= 200 && response.status < 300) {
                    try {
                        resolve(JSON.parse(response.responseText));
                    } catch (error) {
                        reject(error);
                    }
                } else {
                    let detail;
                    try { detail = JSON.parse(response.responseText)?.error; } catch { /* non-JSON */ }
                    reject(new Error(typeof detail === "string" ? detail : `CAGE request failed: ${response.status} ${response.statusText}`));
                }
            },
            onerror: () => reject(new Error("CAGE request failed: network error")),
            ontimeout: () => reject(new Error("CAGE request failed: timeout")),
            onabort: () => reject(new Error("CAGE request aborted")),
        });
    });
}

const cageLookupInFlight = new Map();
let cageOfflineUntil = 0;

function cageHttpUrl (value) {
    try {
        const url = new URL(String(value).trim());
        return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null;
    } catch { return null; }
}

function cageUrlCandidates (profileUrl) {
    const parsed = cageHttpUrl(profileUrl);
    if (!parsed) return [];
    parsed.hash = "";
    const raw = parsed.href;
    // Keep case and query parameters (e.g. Patreon user IDs and YouTube playlists).
    const variants = [raw];
    if (!parsed.search) {
        const normalized = parsed.pathname.toLowerCase() === parsed.pathname ? normalizeProfileURL(raw) : null;
        if (normalized) variants.push(normalized);
        if (/^(?:(?:www|mobile)\.)?twitter\.com$/.test(parsed.hostname)) {
            parsed.hostname = "x.com";
            variants.push(parsed.href);
        }
    }
    return [...new Set(variants)];
}

function cageHasMatch (results) {
    return Boolean(results && (results.artist_accounts.length || results.unsorted_accounts.length));
}

function cageValidResult (result) {
    return Array.isArray(result?.artist_accounts) && Array.isArray(result?.unsorted_accounts);
}

async function findCageByUrl (profileUrl, fresh = false, anchor) {
    const urls = cageUrlCandidates(profileUrl);
    if (!urls.length) return null;
    const cacheKey = `url:${getCageProfileUrlKey(profileUrl)}`;
    if (fresh) clearCageCache(cacheKey);
    const cached = getCageCache(cacheKey);
    if (cached && !fresh) return cached;
    if (cageLookupInFlight.has(cacheKey)) return cageLookupInFlight.get(cacheKey);
    if (!fresh && Date.now() < cageOfflineUntil) return null;
    const pending = (async () => {
        try {
            let result;
            if (urls.length === 1) {
                result = await requestCage({ url: urls[0] }, anchor, anchor ? "Look up this profile" : undefined);
                if (!cageValidResult(result)) throw new Error("Invalid CAGE lookup response");
            } else {
                const response = await requestCage({ urls }, anchor, anchor ? "Look up this profile" : undefined);
                const entries = urls.map(url => response?.results?.by_url?.[url]);
                if (!entries.every(cageValidResult)) throw new Error("Invalid CAGE batch lookup response");
                result = {
                    artist_accounts: dedupeCageAccounts(entries.flatMap(entry => entry.artist_accounts)),
                    unsorted_accounts: dedupeCageAccounts(entries.flatMap(entry => entry.unsorted_accounts)),
                };
            }
            cageOfflineUntil = 0;
            if (cageHasMatch(result)) setCageCache(cacheKey, result);
            return result;
        } catch (error) {
            cageOfflineUntil = Date.now() + 5000;
            console.warn("[Cage Helper] CAGE lookup unavailable", error);
            return null;
        }
    })();
    cageLookupInFlight.set(cacheKey, pending);
    try { return await pending; }
    finally { cageLookupInFlight.delete(cacheKey); }
}

/**
 * @param {string} artistName
 * @returns {Promise<{ artists?: Array<{ name?: string, category?: string, aliases?: string[], accounts?: CageAccount[] }> }|null>}
 */
async function findCageByName (artistName) {
    const normalizedName = artistName.trim();
    if (!normalizedName) return null;
    const cacheKey = `name:${normalizedName.toLowerCase()}`;
    const cached = getCageCache(cacheKey);
    // Only use cache if results are non-empty (have actual matches)
    if (cached && cached.artists?.length > 0) {
        return cached;
    }
    try {
        const results = await requestCage({ name: normalizedName });
        if (!Array.isArray(results?.artists)) throw new Error("Invalid CAGE artist lookup response");
        // Only cache non-empty results
        if (results && results.artists?.length > 0) {
            setCageCache(cacheKey, results);
        }
        return results;
    } catch (error) {
        console.error("[Cage Helper]: CAGE name lookup failed", error);
        return null;
    }
}

/** @param {CageAccount} account */
function getCageAccountDisplay (account) {
    if (account.account) return account.account;
    const name = account.name || account.uid || "Unknown";
    const site = account.site || "Unknown";
    return `${name} (${site})`;
}

/** @param {CageAccount} account */
function getCageAccountStatusClass (account) {
    const existsValue = account?.exists;
    const existsState = existsValue === true || existsValue === "Ripped" || existsValue === "Recheck" || existsValue === "Ripping";

    if (account?.datefailed) return "ex-cage-status-red";
    if (existsValue === "Recheck") return "ex-cage-status-failed";
    if (existsValue === "Ripping") return "ex-cage-status-ripping";
    if (existsValue === "Ripped") return "ex-cage-status-ripped";
    if (existsState) {
        return account?.rip ? "ex-cage-status-purple" : "ex-cage-status-black";
    }
    return account?.rip ? "ex-cage-status-purple-muted" : "ex-cage-status-grey";
}

/** @param {CageAccount} account */
function getCageRipToggleIcon (account) {
    return account?.rip ? "✖" : "⭳";
}

/**
 * @param {CageAccount} account
 * @param {boolean} rip
 */
async function setCageAccountRipStatus (account, rip, anchor) {
    return requestCageAction("account/rip", {
        site: account?.site ?? null,
        uid: account?.uid ?? null,
        hardlink: account?.hardlink ?? null,
        softlink: account?.softlink ?? null,
        rip: Boolean(rip),
    }, undefined, anchor);
}

/** Get contrasting text color for button (inverted/monochrome) */
function getContrastingTextColor (bgColor) {
    // Default to white if can't determine
    if (!bgColor) return "#ffffff";

    // Simple approach: if background is light, use dark; if dark, use light
    // For a + button with high contrast, use white on dark, dark on light
    return "#ffffff";  // Use white for + button in most cases
}

/**
 * Create HTML for account rip toggle buttons
 * @param {CageAccount} account
 * @param {number} index
 * @returns {string}
 */
function createAccountRipToggleHtml (account, index) {
    const link = account.hardlink || account.softlink || "";
    const label = _.escape(getCageAccountDisplay(account));
    const statusClass = getCageAccountStatusClass(account);
    const icon = getCageRipToggleIcon(account);
    const title = account?.rip ? "Unset rip" : "Set rip";
    const showRipNow = Boolean(account?.rip);
    return `
        <li>
            <button
                class="ex-cage-rip-toggle ${statusClass}"
                data-index="${index}"
                data-rip="${account?.rip ? "1" : "0"}"
                title="${title}"
            >${icon}</button>
            ${link
                ? `<a class="ex-cage-account-label ${statusClass}" href="${_.escape(link)}" target="_blank">${label}</a>`
                : `<span class="ex-cage-account-label ${statusClass}">${label}</span>`
            }
            ${showRipNow
                ? `<button class="ex-cage-rip-now ${statusClass}" data-index="${index}" title="Download now">▶︎</button>`
                : ""
            }
        </li>
    `;
}

/** @param {CageAccount[]} accounts */
function getCageArtistStatusClass (accounts) {
    let ripping = false;
    let empty = 0;
    let exists = 0;
    let toDownload = 0;
    let ripped = 0;
    let failed = 0;

    for (const account of accounts) {
        const existsValue = account?.exists;
        const existsState = existsValue === true || existsValue === "Ripped" || existsValue === "Recheck" || existsValue === "Ripping";

        if (existsValue === false) empty += 1;
        if (existsValue === "Ripped") ripped += 1;
        if (existsValue === "Ripping") ripping = true;
        if (existsState) exists += 1;
        if (account?.rip) toDownload += 1;
        if (account?.datefailed || existsValue === "Recheck") failed += 1;
    }

    if (ripping) return "ex-cage-artist-ripping";
    if (ripped === toDownload && ripped > 0) return "ex-cage-artist-ripped";
    if (failed > 0) return "ex-cage-artist-failed";
    if (exists > 0 && (toDownload > 0 || ripped > 0)) return "ex-cage-artist-purple";
    if (toDownload > 0 && exists === 0) return "ex-cage-artist-purple-muted";
    if (exists > 0) return "ex-cage-artist-black";
    return "ex-cage-artist-grey";
}

/** @param {CageAccount[]} accounts */
function dedupeCageAccounts (accounts) {
    const seen = new Set();
    const deduped = [];
    for (const account of accounts) {
        const key = `${account.site || ""}|${account.uid || ""}|${account.hardlink || account.softlink || ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(account);
    }
    return deduped;
}

/**
 * Rematch by showing a temporary refresh button and attempting re-search
 * @param {string} profileUrl The profile URL to rematch
 * @param {JQuery} $targetElement The element that has the cage results after it
 * @param {JQuery} $elementToReplace The cage result element to replace with refresh button
 */
function rematchCageResult (profileUrl, $targetElement, $elementToReplace) {
    if (!profileUrl || !$targetElement || $targetElement.length === 0 || !$elementToReplace || $elementToReplace.length === 0) return;

    const profileKey = getCageProfileUrlKey(profileUrl);
    const $tempRefresh = createCageTempRefresh(profileKey);

    $elementToReplace.replaceWith($tempRefresh);

    const doRematch = () => {
        const normalizedUrl = getCageProfileUrlKey(profileUrl);
        if (normalizedUrl) {
            const cacheKey = `url:${normalizedUrl}`;
            clearCageCache(cacheKey);
            console.log("[Cage Helper]: Cleared cache for:", cacheKey);
        }

        console.log("[Cage Helper]: Fetching fresh results for:", profileUrl);
        return findCageByUrl(profileUrl).then(results => {
            const $activeRefreshes = $(".ex-cage-temp-refresh").filter((_, el) => $(el).attr("data-profile-url") === profileKey);
            if (results && (results.artist_accounts?.length > 0 || results.unsorted_accounts?.length > 0) && $activeRefreshes.length > 0) {
                replaceAllProfileUrlPlaceholdersWithMatches(profileUrl, results, {});
                cageAnnounceMatch();
            }
        }).catch(error => console.error("[Cage Helper]: Rematch failed", error));
    };

    setTimeout(doRematch, 2000);
    setTimeout(() => {
        const $activeRefreshes = $(".ex-cage-temp-refresh").filter((_, el) => $(el).attr("data-profile-url") === profileKey);
        if ($activeRefreshes.length > 0) {
            doRematch();
        }
    }, 5000);
    setTimeout(() => {
        const $activeRefreshes = $(".ex-cage-temp-refresh").filter((_, el) => $(el).attr("data-profile-url") === profileKey);
        if ($activeRefreshes.length > 0) {
            doRematch();
        }
    }, 10000);
}

/**
 * Replace temp refresh button with matched results using the standard addCageMatches flow
 * @param {JQuery} $tempRefresh The temporary refresh button to replace
 * @param {CageSearchResult} results The search results to render
 * @param {TranslationOptionsFull} options Translation options
 */
async function replaceTempRefreshWithMatches ($tempRefresh, results, options) {
    if (!$tempRefresh || $tempRefresh.length === 0) return;

    console.log("[Cage Helper]: Replacing temp refresh with matches:", results);

    const refreshElements = $tempRefresh.toArray();
    for (const refreshElement of refreshElements) {
        const $refresh = $(refreshElement);
        if (!$refresh.parent().length) continue;

        const $tempTarget = $('<span class="ex-cage-ui-temp-target"></span>');
        $refresh.replaceWith($tempTarget);
        await addCageMatches($tempTarget, results, options);
        $tempTarget.remove();
    }
}

/**
 * Create a stable profile URL key for shared placeholder updates.
 * @param {string} profileUrl
 * @returns {string}
 */
function getCageProfileUrlKey (profileUrl) {
    const urls = Array.isArray(profileUrl) ? profileUrl : [profileUrl];
    return urls.map(value => {
        const url = cageHttpUrl(value);
        if (!url) return "";
        url.hash = "";
        if (/^(?:(?:www|mobile)\.)?(?:twitter|x)\.com$/i.test(url.hostname)) {
            url.hostname = "x.com";
            url.pathname = url.pathname.toLowerCase();
        }
        url.pathname = url.pathname.replace(/\/+$/, "") || "/";
        return url.href;
    }).filter(Boolean).join("|");
}

/**
 * Create a standard refresh placeholder for a shared profile URL.
 * @param {string} profileUrl
 * @returns {JQuery}
 */
function createCageTempRefresh (profileUrl) {
    const escapedUrl = _.escape(profileUrl);
    return $(
        `<span class="ex-cage-temp-refresh" data-profile-url="${escapedUrl}" style="display: inline-block;">
            <button style="background: none; color: inherit; border: none; padding: 0; cursor: pointer; font-size: 14px; font-family: system-ui, -apple-system, sans-serif;">🗘</button>
        </span>`
    );
}

/**
 * Replace all no-match placeholders for the same profile URL with temporary refresh indicators.
 * @param {string} profileUrl
 * @param {JQuery} $fallbackElement
 * @returns {JQuery}
 */
function replaceAllCageNoMatchWithTempRefresh (profileUrl, $fallbackElement) {
    const profileKey = getCageProfileUrlKey(profileUrl);
    const $tempRefreshes = $();
    const $noMatchTags = $(".ex-cage-no-match").filter((_, el) => $(el).attr("data-profile-url") === profileKey);

    if ($noMatchTags.length > 0) {
        $noMatchTags.each((_, el) => {
            const $tempRefresh = createCageTempRefresh(profileKey);
            $(el).replaceWith($tempRefresh);
            $tempRefreshes.push($tempRefresh[0]);
        });
    } else if ($fallbackElement && $fallbackElement.length > 0) {
        const $tempRefresh = createCageTempRefresh(profileKey);
        $fallbackElement.replaceWith($tempRefresh);
        $tempRefreshes.push($tempRefresh[0]);
    }

    return $tempRefreshes;
}

/**
 * Replace all refresh placeholders for the same profile URL with matched results.
 * @param {string} profileUrl
 * @param {CageSearchResult} results
 * @param {TranslationOptionsFull} options
 */
async function replaceAllProfileUrlPlaceholdersWithMatches (profileUrl, results, options) {
    const profileKey = getCageProfileUrlKey(profileUrl);
    const $refreshes = $(".ex-cage-temp-refresh").filter((_, el) => $(el).attr("data-profile-url") === profileKey);
    if ($refreshes.length === 0) return;
    await replaceTempRefreshWithMatches($refreshes, results, options);
}

/**
 * @param {JQuery} $target
 * @param {CageSearchResult} results
 * @param {TranslationOptionsFull} options
 */
async function addCageMatches ($target, results, options, sourceProfileUrl, refreshProfile) {
    const artistAccounts = results.artist_accounts || [];
    const unsortedAccounts = results.unsorted_accounts || [];

    if (artistAccounts.length === 0 && unsortedAccounts.length === 0) return;

    // Create or reuse inline container for CAGE results
    let $cageContainer = $target.nextAll(".ex-cage-results-container").first();
    if ($cageContainer.length === 0) {
        $cageContainer = $(noIndents/* HTML */`
            <span class="ex-cage-results-container"></span>
        `);
        $target.after($cageContainer);
    }

    // Group artist accounts by artist name
    const artistMatches = {};
    for (const account of artistAccounts) {
        if (account.artist) {
            if (!artistMatches[account.artist]) {
                artistMatches[account.artist] = [];
            }
            artistMatches[account.artist].push(account);
        }
    }

    // Add artist matches with popup
    for (const artistName in artistMatches) {
        const alreadyRendered = () => [...$cageContainer[0].querySelectorAll(".ex-cage-artist-name[data-artist]")]
            .some(tag => tag.dataset.artist === artistName.toLowerCase());
        if (alreadyRendered()) continue;

        let accounts = artistMatches[artistName];
        const full = await findCageByName(artistName);
        if (!$cageContainer[0].isConnected) return;
        if (alreadyRendered()) continue;
        const fullArtists = full?.artists || [];
        let matchedArtist = fullArtists.find((artist) =>
            (artist?.name || "").toLowerCase() === artistName.toLowerCase()
        ) || {name: artistName};

        if (matchedArtist?.accounts?.length) {
            accounts = matchedArtist.accounts;
        }
        accounts = dedupeCageAccounts(accounts);

        let artistStatusClass = getCageArtistStatusClass(accounts);
        const nameFormat = SETTINGS.get("artist_name_format");
        const getArtistNameHtml = () => {
            const displayName = nameFormat === "short" ? "✓" : _.escape(artistName);
            const favouriteInline = matchedArtist?.favourite ? `<span class="ex-cage-artist-favourite-inline" title="Favourite"> ♥</span>` : "";
            return `${displayName}${favouriteInline}`;
        };
        const $artistTag = $(noIndents/* HTML */`
            <span class="ex-cage-artist-full">
                <span class="ex-cage-artist-name ${artistStatusClass}" data-artist="${_.escape(artistName.toLowerCase())}"></span>
            </span>
        `);
        $artistTag.find(".ex-cage-artist-name").html(getArtistNameHtml());

        const $artistNameSpan = $artistTag.find(".ex-cage-artist-name")[0];
        let repaintPopup;
        let signature = JSON.stringify([matchedArtist, accounts]);
        cageStartSync();
        cageArtistViews.set($artistNameSpan, {name: artistName, apply(record, patch) {
            const next = patch ? {...matchedArtist, ...record} : record;
            const nextAccounts = patch || !Array.isArray(next.accounts) ? accounts : dedupeCageAccounts(next.accounts);
            const digest = JSON.stringify([next, nextAccounts]);
            if (digest === signature) { repaintPopup?.(); return; }
            signature = digest;
            matchedArtist = next;
            accounts = nextAccounts;
            $artistNameSpan.classList.remove(artistStatusClass);
            artistStatusClass = getCageArtistStatusClass(accounts);
            $artistNameSpan.classList.add(artistStatusClass);
            $artistTag.find(".ex-cage-artist-name").html(getArtistNameHtml());
            repaintPopup?.();
        }});
        addTooltip($artistNameSpan, (tip) => {
            tip.content.textContent = "";
            const renderArtistPopup = () => {
                const displayedAccounts = accounts;
                const currentCategory = matchedArtist?.category || null;
                const displayCategory = currentCategory ? String(currentCategory).toLowerCase() : "none";
                const isFavourite = Boolean(matchedArtist?.favourite);
                const categoryHtml = `<span class="ex-cage-artist-popup-category" title="Click to change category">(${_.escape(displayCategory)})</span>`;
                const favouriteButtonHtml = `<button class="ex-cage-artist-popup-favourite ${isFavourite ? "is-favourite" : ""}" data-action="toggle-favourite" title="${isFavourite ? "Remove favourite" : "Mark favourite"}">${isFavourite ? "♥" : "♡"}</button>`;

                // Determine which buttons to show
                const hasDanbooru = matchedArtist?.danbooru ? true : false;
                const buttons = [];

                buttons.push({ label: "🔍︎", action: "show-artist", className: "ex-cage-popup-button-fixed" });

                if (hasDanbooru) {
                    buttons.push({ label: "Refresh Danbooru", action: "refresh-danbooru" });
                }
                buttons.push({ label: "Match and Download All ", action: "search-create" });

                const buttonsHtml = buttons.length > 0 ? `
                    <div class="ex-cage-popup-buttons">
                        ${buttons.map(btn => `<button class="ex-cage-popup-button ${btn.className || ""}" data-action="${btn.action}">${_.escape(btn.label)}</button>`).join("")}
                    </div>
                ` : "";

                const $popup = $(noIndents/* HTML */`
                    <div class="ex-cage-artist-popup">
                        <div class="ex-cage-artist-popup-title ${artistStatusClass}">
                            <span class="ex-cage-artist-popup-title-name">${_.escape(artistName)}</span>
                            <span class="ex-cage-artist-popup-title-actions">
                                ${favouriteButtonHtml}
                                ${categoryHtml}
                                <span class="ex-cage-popup-settings-icon" title="Settings">⚙</span>
                            </span>
                        </div>
                        <ul>
                            ${displayedAccounts.map((acc, index) => createAccountRipToggleHtml(acc, index)).join("")}
                        </ul>
                        ${buttonsHtml}
                    </div>
                `);

                $popup.on("click", ".ex-cage-popup-settings-icon", (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (tip && tip.hide) tip.hide();
                    showSettings();
                });

                $popup.on("click", ".ex-cage-artist-popup-favourite", async (event) => {
                    event.preventDefault();
                    event.stopPropagation();

                    const nextFavourite = !Boolean(matchedArtist?.favourite);
                    const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                    button.disabled = true;

                    try {
                        const response = await requestCageAction("artist/toggle-favourite", {
                            name: artistName,
                            favourite: nextFavourite,
                        }, undefined, button);
                        if (matchedArtist) matchedArtist.favourite = Boolean(response?.favourite);
                        clearCageCache(`name:${artistName.toLowerCase()}`);

                        const $titleName = $popup.find(".ex-cage-artist-popup-title-name");
                        const $titleActions = $popup.find(".ex-cage-artist-popup-title-actions");
                        const $artistNameSpan = $artistTag.find(".ex-cage-artist-name");
                        if ($artistNameSpan.length) {
                            $artistNameSpan.html(getArtistNameHtml());
                        }
                        if ($titleName.length) {
                            $titleName.text(artistName);
                        }
                        if ($titleActions.length) {
                            $titleActions.html(`<button class="ex-cage-artist-popup-favourite ${matchedArtist?.favourite ? "is-favourite" : ""}" data-action="toggle-favourite" title="${matchedArtist?.favourite ? "Remove favourite" : "Mark favourite"}">${matchedArtist?.favourite ? "♥" : "♡"}</button>${categoryHtml}<span class="ex-cage-popup-settings-icon" title="Settings">⚙</span>`);
                        }
                    } catch (error) {
                        console.error("[Cage Helper]: Favourite update failed", error);

                    } finally {
                        button.disabled = false;
                        repaintPopup?.();
                    }
                });

                $popup.on("click", ".ex-cage-artist-popup-category", async (event) => {
                    event.preventDefault();
                    event.stopPropagation();

                    try {
                        const categoriesResponse = await requestCage({ endpoint: "/categories", method: "GET" }, event.currentTarget, "Load artist categories");
                        const categories = categoriesResponse?.categories || [];

                        const $dropdown = $(
                            `<select class="ex-cage-category-dropdown" style="font-size: 10px; padding: 2px; border: 1px solid #ccc; border-radius: 3px; background: white; padding-right: 22px;">
                                ${categories.map(cat => `<option value="${_.escape(cat)}" ${cat === (currentCategory || "None") ? "selected" : ""}>${_.escape(cat)}</option>`).join("")}
                            </select>`
                        );

                        const $categorySpan = $(event.currentTarget);
                        $categorySpan.replaceWith($dropdown);
                        $dropdown.focus();

                        $dropdown.on("change", async () => {
                            const newCategory = $dropdown.val();
                            try {
                                await requestCageAction("artist/update-category", {
                                    name: artistName,
                                    category: newCategory,
                                }, undefined, $dropdown[0]);

                                const updatedCategory = newCategory === "None" ? null : newCategory;
                                if (matchedArtist) matchedArtist.category = updatedCategory;
                                clearCageCache(`name:${artistName.toLowerCase()}`);

                                tip.content.textContent = "";
                                tip.content.appendChild(renderArtistPopup()[0]);
                            } catch (error) {
                                console.error("[Cage Helper]: Category update failed", error);

                                tip.content.textContent = "";
                                tip.content.appendChild(renderArtistPopup()[0]);
                            }
                        });

                        $dropdown.on("blur", () => {
                            tip.content.textContent = "";
                            tip.content.appendChild(renderArtistPopup()[0]);
                        });
                    } catch (error) {
                        console.error("[Cage Helper]: Failed to load categories", error);
                        // The category request notice already shows the error.
                    }
                });

                $popup.on("click", ".ex-cage-rip-toggle", async (event) => {
                    event.preventDefault();
                    event.stopPropagation();

                    const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                    const $button = $(button);
                    const index = Number($button.attr("data-index"));
                    const current = $button.attr("data-rip") === "1";
                    const next = !current;

                    const account = displayedAccounts[index];
                    if (!account) return;

                    button.disabled = true;
                    try {
                        await setCageAccountRipStatus(account, next, button);
                        account.rip = next;
                        $button.attr("data-rip", next ? "1" : "0");
                        $button.text(getCageRipToggleIcon(account));
                        $button.attr("title", next ? "Unset rip" : "Set rip");

                        const statusClass = getCageAccountStatusClass(account);
                        const $label = $button.closest("li").find(".ex-cage-account-label");
                        const $toggleButton = $button.closest("li").find(".ex-cage-rip-toggle");
                        const $ripNowButton = $button.closest("li").find(".ex-cage-rip-now");
                        const classesToRemove = "ex-cage-status-red ex-cage-status-failed ex-cage-status-ripping ex-cage-status-ripped ex-cage-status-purple-muted ex-cage-status-grey ex-cage-status-purple ex-cage-status-black";
                        $label.removeClass(classesToRemove);
                        $label.addClass(statusClass);
                        $toggleButton.removeClass(classesToRemove);
                        $toggleButton.addClass(statusClass);
                        $ripNowButton.removeClass(classesToRemove);
                        $ripNowButton.addClass(statusClass);

                        if (next) {
                            if ($ripNowButton.length === 0) {
                                $label.after(`<button class="ex-cage-rip-now ${statusClass}" data-index="${index}" title="Download now">▶︎</button>`);
                            }
                        } else {
                            $ripNowButton.remove();
                        }
                    } catch (error) {
                        console.error("[Cage Helper]: CAGE rip status update failed", error);

                    } finally {
                        button.disabled = false;
                        repaintPopup?.();
                    }
                });

                $popup.on("click", ".ex-cage-rip-now", async (event) => {
                    event.preventDefault();
                    event.stopPropagation();

                    const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                    const $button = $(button);
                    const index = Number($button.attr("data-index"));
                    const account = displayedAccounts[index];
                    if (!account) return;

                    button.disabled = true;
                    try {
                        await requestCageAction("account/rip-now", {
                            site: account?.site ?? null,
                            uid: account?.uid ?? null,
                            hardlink: account?.hardlink ?? null,
                            softlink: account?.softlink ?? null,
                        }, undefined, button);
                    } catch (error) {
                        console.error("[Cage Helper]: CAGE rip-now failed", error);

                    } finally {
                        button.disabled = false;
                        repaintPopup?.();
                    }
                });

                $popup.on("click", ".ex-cage-popup-button", (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                    const action = $(button).attr("data-action");
                    const $artistNameElement = $popup.closest(".ex-cage-artist-popup").prev() || $artistTag;
                    const noticeSource = cageNoticeAnchor(button, tip.target);

                    // Close the popup immediately
                    if (tip && tip.hide) tip.hide();

                    // Fire action in background without waiting
                    if (action === "refresh-danbooru") {
                        const link = matchedArtist?.links?.[0] || "";
                        requestCageAction("artist/refresh-danbooru", {
                            artist_name: artistName
                        }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Refresh danbooru failed", error));
                        rematchCageResult(link, $target, $artistTag);
                    } else if (action === "show-artist") {
                        requestCageAction("show-artist", {
                            artist_name: artistName
                        }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Show artist failed", error));
                    } else if (action === "search-create") {
                        const link = matchedArtist?.links?.[0] || "";
                        requestCageAction("artist/search-create", {
                            artist_name: artistName,
                            link: link
                        }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Match and Download All  failed", error));
                        if (link) rematchCageResult(link, $target, $artistTag);
                    }
                });

                return $popup;
            };

            let painted;
            repaintPopup = () => {
                if (!tip.tooltip.isConnected) { repaintPopup = undefined; return; }
                if (painted === signature || tip.content.querySelector("select, button:disabled, :focus")) return;
                painted = signature;
                tip.content.replaceChildren(renderArtistPopup()[0]);
            };
            repaintPopup();
            void cageRefreshArtistOnHover(artistName).catch(error =>
                console.warn("[Cage Helper] Artist details refresh failed", error));
        }, { preferAbove: true });

        $cageContainer.append($artistTag);
    }

    // Add unsorted account matches with full popup
    for (const account of unsortedAccounts) {
        const key = `${account.site || ""}|${account.uid || ""}|${account.hardlink || account.softlink || ""}`;
        if ($cageContainer.find(`.ex-cage-unsorted-account[data-key="${_.escape(key)}"]`).length > 0) {
            continue;
        }
        const statusClass = getCageAccountStatusClass(account);
        const $accountTag = $(noIndents/* HTML */`
            <span class="ex-cage-unsorted-account" data-key="${_.escape(key)}">
                <button type="button" class="ex-cage-account-asterisk ex-cage-unsorted-plus ${statusClass}" aria-label="Match and Download All" title="Match and Download All: ${_.escape(getCageAccountDisplay(account))}">+</button>
            </span>
        `);

        const plus = $accountTag.find(".ex-cage-unsorted-plus")[0];
        const profileUrl = sourceProfileUrl || account?.softlink || account?.hardlink;
        const profileKey = profileUrl && getCageProfileUrlKey(profileUrl);
        plus.addEventListener("click", async event => {
            if (!event.isTrusted) return;
            event.preventDefault();
            event.stopPropagation();
            if (!profileKey || plus.disabled) return;
            const existing = cageProfileActions.get(profileKey);
            plus.disabled = true;
            if (options.ruleName !== "CAGE page profile") plus.textContent = "…";
            let pending = existing;
            try {
                if (!pending) {
                    const creation = startCageMatchAndDownload(profileUrl, plus);
                    if (!creation) return;
                    pending = runCageProfileAction(profileUrl, "artist/search-create", creation, plus);
                    cageProfileActions.set(profileKey, pending);
                }
                const { result } = await pending;
                if (!result?.artist_accounts?.length) return;
                if (!existing) cageAnnounceMatch();
                if (!plus.isConnected) return;
                if (refreshProfile) await refreshProfile(result);
                else {
                    $accountTag.remove();
                    await addCageMatches($target, result, options);
                }
            } catch (error) {
                console.warn("[Cage Helper] Could not refresh the Unsorted badge", error);
            } finally {
                if (!existing && cageProfileActions.get(profileKey) === pending) cageProfileActions.delete(profileKey);
                plus.disabled = false;
                plus.textContent = "+";
            }
        });
        addTooltip(plus, (tip) => {
            tip.content.textContent = "";

            const $popup = $(noIndents/* HTML */`
                <div class="ex-cage-artist-popup">
                    <ul>
                        ${createAccountRipToggleHtml(account, 0)}
                    </ul>
                    <div class="ex-cage-popup-buttons">
                        <button class="ex-cage-popup-button ex-cage-popup-button-fixed" data-action="show-account">🔍︎</button>
                        <button class="ex-cage-popup-button" data-action="convert-to-artist">Convert to Artist</button>
                        <button class="ex-cage-popup-button" data-action="search-create">Match and Download All </button>
                    </div>
                </div>
            `);

            $popup.on("click", ".ex-cage-rip-toggle", async (event) => {
                event.preventDefault();
                event.stopPropagation();

                const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                const $button = $(button);
                const index = Number($button.attr("data-index")) || 0;
                const current = $button.attr("data-rip") === "1";
                const next = !current;

                button.disabled = true;
                try {
                    await setCageAccountRipStatus(account, next, button);
                    account.rip = next;
                    $button.attr("data-rip", next ? "1" : "0");
                    $button.text(getCageRipToggleIcon(account));
                    $button.attr("title", next ? "Unset rip" : "Set rip");

                    const statusClass = getCageAccountStatusClass(account);
                    const $label = $button.closest("li").find(".ex-cage-account-label");
                    const $toggleButton = $button.closest("li").find(".ex-cage-rip-toggle");
                    const $ripNowButton = $button.closest("li").find(".ex-cage-rip-now");
                    const classesToRemove = "ex-cage-status-red ex-cage-status-failed ex-cage-status-ripping ex-cage-status-ripped ex-cage-status-purple-muted ex-cage-status-grey ex-cage-status-purple ex-cage-status-black";
                    $label.removeClass(classesToRemove);
                    $label.addClass(statusClass);
                    $toggleButton.removeClass(classesToRemove);
                    $toggleButton.addClass(statusClass);
                    $ripNowButton.removeClass(classesToRemove);
                    $ripNowButton.addClass(statusClass);

                    if (next) {
                        if ($ripNowButton.length === 0) {
                            $label.after(`<button class="ex-cage-rip-now ${statusClass}" data-index="${index}" title="Download now">▶︎</button>`);
                        }
                    } else {
                        $ripNowButton.remove();
                    }
                } catch (error) {
                    console.error("[Cage Helper]: CAGE rip status update failed", error);

                } finally {
                    button.disabled = false;
                }
            });

            $popup.on("click", ".ex-cage-rip-now", async (event) => {
                event.preventDefault();
                event.stopPropagation();

                const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                button.disabled = true;
                try {
                    await requestCageAction("account/rip-now", {
                        site: account?.site ?? null,
                        uid: account?.uid ?? null,
                        hardlink: account?.hardlink ?? null,
                        softlink: account?.softlink ?? null,
                    }, undefined, button);
                } catch (error) {
                    console.error("[Cage Helper]: CAGE rip-now failed", error);

                } finally {
                    button.disabled = false;
                }
            });

            $popup.on("click", ".ex-cage-popup-button", (event) => {
                event.preventDefault();
                event.stopPropagation();
                const button = /** @type {HTMLButtonElement} */ (event.currentTarget);
                const action = $(button).attr("data-action");
                const accountKey = `${account.site || ""}|${account.uid || ""}|${account.hardlink || account.softlink || ""}`;
                    const noticeSource = cageNoticeAnchor(button, tip.target);

                // Close the popup immediately
                if (tip && tip.hide) tip.hide();

                // Fire action in background without waiting
                if (action === "convert-to-artist") {
                    const profileUrl = account?.softlink || account?.hardlink || "";
                    requestCageAction("account/convert-to-artist", {
                        site: account?.site ?? null,
                        uid: account?.uid ?? null,
                        hardlink: account?.hardlink ?? null,
                        softlink: account?.softlink ?? null,
                    }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Convert to artist failed", error));
                    rematchCageResult(profileUrl, $target, $accountTag);
                } else if (action === "show-account") {
                    requestCageAction("show-account", {
                        site: account?.site ?? null,
                        uid: account?.uid ?? null,
                        hardlink: account?.hardlink ?? null,
                        softlink: account?.softlink ?? null,
                    }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Show account failed", error));
                } else if (action === "search-create") {
                    const profileUrl = account?.softlink || account?.hardlink || "";
                    requestCageAction("account/search-create", {
                        site: account?.site ?? null,
                        uid: account?.uid ?? null,
                        hardlink: account?.hardlink ?? null,
                        softlink: account?.softlink ?? null,
                    }, undefined, noticeSource).catch(error => console.error("[Cage Helper]: Match and Download All  failed", error));
                    rematchCageResult(profileUrl, $target, $accountTag);
                }
            });

            tip.content.appendChild($popup[0]);
        });

        $cageContainer.append($accountTag);
    }
}

const CAGE_SYNC_KEY = `cage-library-changed:${CAGE_API_URL}`;
const cageWatchedBadges = new Map();
const cageArtistViews = new Map();
const cageArtistFreshAt = new Map();
const cageArtistInFlight = new Set();
let cageSyncEpoch = 0;
const cageArtistKey = name => String(name || "").toLowerCase();
function cageArtistApply(name, record, patch = false) {
    const key = cageArtistKey(name);
    if (!patch) cageArtistFreshAt.set(key, Date.now());
    const cached = getCageCache(`name:${key}`);
    if (!patch && !cached) setCageCache(`name:${key}`, {artists: [record]});
    else if (cached?.artists) {
        const exists = cached.artists.some(artist => cageArtistKey(artist.name) === key);
        const artists = cached.artists.map(artist => cageArtistKey(artist.name) === key ? (patch ? {...artist, ...record} : record) : artist);
        if (!exists && !patch) artists.unshift(record);
        setCageCache(`name:${key}`, {artists});
    }
    for (const [node, view] of cageArtistViews) {
        if (!node.isConnected) { cageArtistViews.delete(node); continue; }
        if (cageArtistKey(view.name) === key) view.apply(record, patch);
    }
}
async function cageSyncArtistViews(epoch) {
    const all = new Map();
    for (const [node, view] of cageArtistViews) {
        if (!node.isConnected) cageArtistViews.delete(node);
        else all.set(cageArtistKey(view.name), view.name);
    }
    const names = [...all.values()];
    for (let start = 0; start < names.length; start += 20) {
        const batch = names.slice(start, start + 20);
        const response = await requestCage({names: batch});
        if (epoch !== cageSyncEpoch) return;
        const byName = response?.results?.by_name;
        if (!byName) return;
        for (const name of batch) {
            const exact = byName[name]?.artists?.find(artist => cageArtistKey(artist.name) === cageArtistKey(name));
            if (exact) cageArtistApply(name, exact);
            else if (Array.isArray(byName[name]?.artists)) clearCageCache(`name:${cageArtistKey(name)}`);
        }
    }
}
async function cageRefreshArtistOnHover(name) {
    const key = cageArtistKey(name);
    if (Date.now() < cageOfflineUntil || cageArtistInFlight.has(key) || Date.now() - (cageArtistFreshAt.get(key) || 0) < 2200) return;
    const epoch = cageSyncEpoch;
    cageArtistInFlight.add(key);
    try {
        const response = await requestCage({name});
        if (epoch !== cageSyncEpoch) return;
        const exact = response?.artists?.find(artist => cageArtistKey(artist.name) === key);
        if (exact) cageArtistApply(name, exact);
    } catch (error) { console.debug("[Cage Helper] Could not refresh artist details", error); }
    finally { cageArtistInFlight.delete(key); }
}
function cageAcceptChange(patch) {
    cageSyncEpoch++;
    // Discard cached artist and URL results, not existing DOM views.
    for (const key of cageCache.keys()) {
        if (!patch || key !== `name:${cageArtistKey(patch.name)}`) cageCache.delete(key);
    }
    if (patch && typeof patch.name === "string") cageArtistApply(patch.name, patch, true);
}
let cageRecentArtists = [];
let cageLibraryRevision;
let cageRecentRead;
let cageRecentUnsupported = false;
let cageSyncStarted = false;
let cageSyncTimer;
let cageSyncActive = false;
let cageSyncAgain = false;

function cageAnnounceMatch (patch, refreshPanel = true) {
    cageAcceptChange(patch);
    // Script storage bridges different website origins, including different tabs.
    try { GM_setValue(CAGE_SYNC_KEY, {nonce: `${Date.now()}:${Math.random()}`, patch: patch || null}); }
    catch (error) { console.warn("[Cage Helper] Could not broadcast match", error); }
    cageScheduleBadgeSync();
    if (refreshPanel && cageRecentPanel) void cageRecentPanel.update(true);
    void cageReadRecent();
}

function cageScheduleBadgeSync () {
    if (cageSyncActive) { cageSyncAgain = true; return; }
    if (cageSyncTimer !== undefined) clearTimeout(cageSyncTimer);
    cageSyncTimer = setTimeout(() => { cageSyncTimer = undefined; void cageSyncBadges(); }, 300);
}

async function cageSyncBadges () {
    if (cageSyncActive) { cageSyncAgain = true; return; }
    cageSyncActive = true;
    const epoch = cageSyncEpoch;
    try {
        await cageSyncArtistViews(epoch);
        if (epoch !== cageSyncEpoch) return;
        const grouped = new Map();
        for (const [slot, entry] of cageWatchedBadges) {
            if (!slot.isConnected) { cageWatchedBadges.delete(slot); continue; }
            const key = getCageProfileUrlKey(entry.url);
            if (!grouped.has(key)) grouped.set(key, { urls: new Set(), entries: [] });
            const group = grouped.get(key);
            cageUrlCandidates(entry.url).forEach(url => group.urls.add(url));
            group.entries.push(entry);
        }
        const jobs = [...grouped.entries()];
        for (let i = 0; i < jobs.length; i += 24) {
            const batch = jobs.slice(i, i + 24);
            const urls = [...new Set(batch.flatMap(([, group]) => [...group.urls]))];
            if (!urls.length) continue;
            const response = await requestCage({ urls });
            if (epoch !== cageSyncEpoch) return;
            const byUrl = response?.results?.by_url;
            if (!byUrl) break;
            for (const [key, group] of batch) {
                const hits = [...group.urls].map(url => byUrl[url]);
                if (!hits.every(cageValidResult)) continue;
                const result = {
                    artist_accounts: dedupeCageAccounts(hits.flatMap(hit => hit.artist_accounts)),
                    unsorted_accounts: dedupeCageAccounts(hits.flatMap(hit => hit.unsorted_accounts)),
                };
                if (cageHasMatch(result)) setCageCache(`url:${key}`, result);
                else clearCageCache(`url:${key}`);
                for (const entry of group.entries) entry.update(result);
                if (cageRecentPanel?.key === key) void cageRecentPanel.update(false, result);
            }
        }
    } catch (error) {
        console.debug("[Cage Helper] Could not refresh badges", error);
    } finally {
        cageSyncActive = false;
        if (cageSyncAgain) { cageSyncAgain = false; cageScheduleBadgeSync(); }
    }
}

async function cageReadRecent () {
    if (cageRecentUnsupported) return;
    if (cageRecentRead) return cageRecentRead;
    cageRecentRead = (async () => {
        try {
            const result = await requestCage({ endpoint: "/artist/recent", method: "GET" });
            if (!Array.isArray(result?.artists) || typeof result.revision !== "string") throw new Error("Invalid CAGE recents response");
            const changed = cageLibraryRevision !== undefined && cageLibraryRevision !== result.revision;
            cageLibraryRevision = result.revision;
            cageRecentArtists = result.artists.filter(item => typeof item?.id === "string" && typeof item?.name === "string").slice(0, 12);
            if (changed) { cageAcceptChange(); cageScheduleBadgeSync(); }
            if (cageRecentPanel) cageRecentPanel.update(changed);
        } catch (error) {
            cageRecentArtists = [];
            if (cageRecentPanel) void cageRecentPanel.update();
            if (/failed: 404\b/.test(error.message)) cageRecentUnsupported = true;
        }
    })();
    try { return await cageRecentRead; }
    finally { cageRecentRead = undefined; }
}

function cageStartSync () {
    if (cageSyncStarted) return;
    cageSyncStarted = true;
    if (typeof GM_addValueChangeListener === "function") {
        GM_addValueChangeListener(CAGE_SYNC_KEY, (_key, _previous, _next, remote) => {
            if (!remote) return;
            cageAcceptChange(_next?.patch);
            cageScheduleBadgeSync();
            void cageReadRecent();
        });
    }
    const refresh = () => {
        if (document.hidden) return;
        cageScheduleBadgeSync();
        void cageReadRecent();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    setInterval(() => {
        for (const slot of cageWatchedBadges.keys()) if (!slot.isConnected) cageWatchedBadges.delete(slot);
        for (const [node] of cageArtistViews) if (!node.isConnected) cageArtistViews.delete(node);
        for (const [key, time] of cageArtistFreshAt) if (Date.now() - time > 60000) cageArtistFreshAt.delete(key);
        if (document.hidden) return;
        cageScheduleBadgeSync();
        if (!cageRecentUnsupported) void cageReadRecent();
    }, 10000);
    void cageReadRecent();
}

const cageProfileSlots = new WeakMap();
const cageProfileActions = new Map();

async function renderCageProfile (element, profileUrl, options, fresh = false, supplied) {
    const profileKey = getCageProfileUrlKey(profileUrl);
    if (!profileKey || !element.isConnected || options.isCurrent?.() === false) return;
    cageStartSync();
    let slots = cageProfileSlots.get(element);
    if (!slots) cageProfileSlots.set(element, slots = new Map());
    const old = slots.get(profileKey);
    if (!fresh && old?.isConnected) return;
    const slot = document.createElement("span");
    slot.className = "ex-cage-profile-slot";
    if (old) cageWatchedBadges.delete(old);
    if (old?.isConnected) old.replaceWith(slot);
    else element.after(slot);
    slots.set(profileKey, slot);
    const anchor = document.createElement("span");
    slot.append(anchor);
    slot.setAttribute("aria-busy", "true");
    const result = supplied === undefined ? await findCageByUrl(profileUrl, fresh, options.noticeAnchor) : supplied;
    if (!slot.isConnected) return;
    slot.removeAttribute("aria-busy");
    function watch (initial) {
        cageWatchedBadges.set(slot, { url: profileUrl, update: next => {
            if (!slot.isConnected || cageProfileActions.has(profileKey) || cageRecentAttachments.has(profileKey)) return;
            const identities = result => JSON.stringify([
                [...new Set((result?.artist_accounts || []).map(a => a.artist))].sort(),
                (result?.unsorted_accounts || []).map(a => [a.site, a.uid, a.name, a.rip, a.exists, a.datefailed, a.softlink, a.hardlink]).sort(),
            ]);
            if (initial === null || identities(next) !== identities(initial)) {
                void renderCageProfile(element, profileUrl, options, true, next);
            }
        } });
    }
    watch(result);
    if (cageHasMatch(result)) {
        await addCageMatches($(anchor), result, options, profileUrl, next => renderCageProfile(element, profileUrl, options, true, next));
        return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ex-cage-no-match-button";
    const tag = document.createElement("span");
    tag.className = "ex-cage-no-match";
    tag.append(button);
    slot.append(tag);

    function setState (state, message = "") {
        const offline = state === "offline";
        const busy = state === "busy";
        button.disabled = busy;
        button.textContent = offline ? "⚙" : busy && options.ruleName !== "CAGE page profile" ? "…" : "+";
        button.setAttribute("aria-label", offline ? "CAGE connection settings" : busy ? "Waiting for CAGE" : "Match and Download All");
        button.title = message || (offline ? "Cannot reach CAGE. Open connection settings." : busy ? "Waiting for CAGE…" : "Match and Download All (right-click for unsorted download)");
        button.dataset.cageState = state;
    }
    setState(result === null ? "offline" : "unmatched");
    if (result !== null) void loadCageCreationCategories().catch(() => {});

    async function runAction (route, creation) {
        if (button.dataset.cageState !== "unmatched") return;
        const existing = cageProfileActions.get(profileKey);
        setState("busy");
        const pending = existing || runCageProfileAction(profileUrl, route, creation, button);
        if (!existing) cageProfileActions.set(profileKey, pending);
        let outcome;
        try { outcome = await pending; }
        finally {
            if (cageProfileActions.get(profileKey) === pending) cageProfileActions.delete(profileKey);
        }
        if (!slot.isConnected) return;
        if (cageHasMatch(outcome.result)) {
            if (!existing) cageAnnounceMatch();
            await renderCageProfile(element, profileUrl, options, true, outcome.result);
        } else if (outcome.result === null) {
            setState("offline", outcome.message);
        } else {
            setState("unmatched", outcome.message);
        }
    }

    button.addEventListener("click", event => {
        if (!event.isTrusted) return;
        event.preventDefault();
        event.stopPropagation();
        if (button.dataset.cageState === "offline") showSettings(true);
        else if (button.dataset.cageState === "unmatched") {
            if (cageProfileActions.has(profileKey)) {
                void runAction("artist/search-create");
                return;
            }
            const creation = startCageMatchAndDownload(profileUrl, button);
            if (creation) void runAction("artist/search-create", creation);
        }
    });
    button.addEventListener("contextmenu", event => {
        if (!event.isTrusted || button.dataset.cageState !== "unmatched") return;
        event.preventDefault();
        event.stopPropagation();
        if (window.confirm("Download this account as Unsorted instead of matching the artist?")) {
            void runAction("account/add-unsorted");
        }
    });
}

function startCageMatchAndDownload (profileUrl, anchor) {
    const link = cageUrlCandidates(profileUrl)[0];
    if (!link) return null;
    if (cageRecentAttachments.has(getCageProfileUrlKey(link))) {
        showMessage("CAGE is already adding this account to a recent artist.", anchor);
        return null;
    }
    const host = CAGE_API_URL;
    const source = cageNoticeAnchor(anchor);
    const creation = requestCageAction("artist/search-create", { link, track_creation: true }, undefined, source);
    showCageCreationCategory(anchor, async category => {
        if (category === undefined) return;
        try {
            const started = await creation;
            if (!started?.creation_id || host !== CAGE_API_URL) {
                showMessage("CAGE could not apply the category. Check the desktop app.", source, "error");
                return;
            }
            await requestCageAction("artist/creation-category", { creation_id: started.creation_id, category }, undefined, source);
        } catch (error) {
            // The request notice already shows the error.
        }
    });
    return creation;
}

let cageCategoryCache;
let cageCategoryDialog;

function loadCageCreationCategories (anchor) {
    const host = CAGE_API_URL;
    if (cageCategoryCache?.host === host && Date.now() < cageCategoryCache.until) {
        return cageCategoryCache.promise;
    }
    const entry = { host, until: Infinity };
    cageCategoryCache = entry;
    entry.promise = requestCage({ endpoint: "/categories", method: "GET" }, anchor, anchor ? "Load artist categories" : undefined).then(result => {
        entry.until = Date.now() + 30_000;
        return result;
    }).catch(error => {
        if (cageCategoryCache === entry) cageCategoryCache = undefined;
        throw error;
    });
    return entry.promise;
}

function showCageCreationCategory (anchor, onChoose) {
    cageCategoryDialog?.close();
    const host = CAGE_API_URL;
    const menu = document.createElement("div");
    menu.className = "ex-cage-creation-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Choose an artist category in CAGE");
    menu.tabIndex = -1;
    menu.style.cssText = "position:fixed;z-index:2147483647;box-sizing:border-box;width:min(250px,calc(100vw - 12px));max-height:min(55vh,360px);overflow:auto;padding:4px;border:1px solid #7a8490;border-radius:7px;background:Canvas;color:CanvasText;box-shadow:0 4px 16px #0005;font:14px system-ui;text-align:start;";
    const status = document.createElement("div");
    status.setAttribute("role", "status");
    status.style.padding = "7px 9px";
    status.textContent = "Loading CAGE categories…";
    menu.append(status);
    document.body.append(menu);
    anchor.setAttribute("aria-expanded", "true");
    const events = new AbortController();
    const listener = { capture: true, signal: events.signal };
    const options = [];
    let open = true;
    let pagePoint;
    let above;
    function position () {
        if (anchor.isConnected || !pagePoint) {
            const rect = anchor.getBoundingClientRect();
            pagePoint = { x: rect.left + window.scrollX, top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY };
        }
        const x = pagePoint.x - window.scrollX;
        const top = pagePoint.top - window.scrollY;
        const bottom = pagePoint.bottom - window.scrollY;
        if (above === undefined) above = window.innerHeight - bottom < Math.min(260, window.innerHeight * .55) && top > window.innerHeight - bottom;
        menu.style.left = `${Math.max(6, Math.min(x, window.innerWidth - menu.offsetWidth - 6))}px`;
        menu.style.top = `${above ? top - menu.offsetHeight - 3 : bottom + 3}px`;
    }
    function close (restoreFocus = false) {
        if (!open) return;
        open = false;
        events.abort();
        menu.remove();
        anchor.setAttribute("aria-expanded", "false");
        if (cageCategoryDialog?.close === close) cageCategoryDialog = undefined;
        if (restoreFocus && anchor.isConnected && !anchor.disabled) anchor.focus({ preventScroll: true });
    }
    cageCategoryDialog = { close };
    function addOption (label, category) {
        const option = document.createElement("button");
        option.type = "button";
        option.setAttribute("role", "menuitem");
        option.textContent = label;
        option.style.cssText = "display:block;box-sizing:border-box;width:100%;border:0;border-radius:4px;padding:7px 9px;background:transparent;color:inherit;font:inherit;text-align:start;cursor:pointer;overflow-wrap:anywhere;";
        option.addEventListener("pointerenter", () => { option.style.background = "Highlight"; option.style.color = "HighlightText"; });
        option.addEventListener("pointerleave", () => { option.style.background = "transparent"; option.style.color = "inherit"; });
        option.addEventListener("click", event => {
            if (!event.isTrusted || !open) return;
            event.preventDefault();
            event.stopPropagation();
            close();
            if (host === CAGE_API_URL) void onChoose(category);
        });
        options.push(option);
        menu.append(option);
    }
    const outside = event => { if (!event.composedPath().includes(menu)) close(); };
    document.addEventListener("pointerdown", outside, listener);
    document.addEventListener("click", outside, listener);
    document.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        close(true);
    }, listener);
    menu.addEventListener("keydown", event => {
        if (event.key === "Tab") { close(); return; }
        if (!options.length || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const current = options.indexOf(document.activeElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1
            : event.key === "ArrowDown" ? (current + 1) % options.length
                : current <= 0 ? options.length - 1 : current - 1;
        options[next].focus();
    });
    window.addEventListener("scroll", position, listener);
    window.addEventListener("resize", position, listener);
    position();
    menu.focus({ preventScroll: true });
    void loadCageCreationCategories(menu).then(result => {
        if (!open || host !== CAGE_API_URL) return;
        if (result?.live_creation_category !== true) {
            status.textContent = "Update the CAGE desktop script to choose a category. Creation continues with the default.";
        } else {
            status.remove();
            addOption("No category", null);
            const categories = [...new Set((Array.isArray(result.categories) ? result.categories : [])
                .filter(name => typeof name === "string" && name.trim() && name !== "None"))];
            categories.forEach(name => addOption(name, name));
        }
        position();
    }).catch(() => {
        if (!open) return;
        status.textContent = "Could not load categories. Creation continues with the default.";
        position();
    });
}

async function runCageProfileAction (profileUrl, route, creation, anchor) {
    const source = cageNoticeAnchor(anchor);
    const link = cageUrlCandidates(profileUrl)[0];
    if (!link) return { result: null };
    // Check current state again before creating anything from a stale badge.
    const before = creation ? undefined : await findCageByUrl(profileUrl, true);
    if (!creation && (before === null || cageHasMatch(before))) return { result: before };
    let acknowledged = false;
    try {
        const response = await (creation || requestCageAction(route, { link }, undefined, source));
        acknowledged = response?.ok === true;
    } catch (error) {
        console.warn("[Cage Helper] CAGE did not confirm the action", error);
    }
    // Never retry the write: a timeout does not mean CAGE did not receive it.
    let result = before;
    for (const delay of acknowledged ? [2000, 3000, 5000, 7000, 10000] : [1500]) {
        await new Promise(resolve => setTimeout(resolve, delay));
        result = await findCageByUrl(profileUrl, true);
        if (route === "artist/search-create" ? result?.artist_accounts?.length : cageHasMatch(result)) return { result };
        if (result === null) break;
    }
    const message = result === null ? "CAGE is unreachable. Open connection settings."
        : acknowledged ? "Request sent to CAGE. No match visible yet; check CAGE before trying again."
        : "CAGE did not confirm the request. Check CAGE before trying again.";
    if (acknowledged) showMessage(message, source, result === null ? "error" : "info");
    return { result, message };
}

/**
 * Translate an artist on the given element using the url to their profile
 * @param {HTMLElement} element The element to attach the translations
 * @param {string} profileUrl The artist's urls to translate
 * @param {TranslationOptionsFull} options Translation options
 */
async function translateArtistByURL (element, profileUrl, options) {
    if (profileUrl) await renderCageProfile(element, profileUrl, options);
}
/**
 * Translate an artist on the given element using the their name
 * @param {HTMLElement} element The element to attach the translations
 * @param {string} artistName The artist name
 * @param {TranslationOptionsFull} options Translation options
 */
async function translateArtistByName (element, artistName, options) {
    if (!artistName) return;

    const results = await findCageByName(artistName);
    if (results === null && element.isConnected) {
        if (!element.nextElementSibling?.matches(".ex-cage-name-offline")) {
            const settingsButton = document.createElement("button");
            settingsButton.type = "button";
            settingsButton.className = "ex-cage-no-match-button ex-cage-name-offline";
            settingsButton.dataset.cageState = "offline";
            settingsButton.textContent = "⚙";
            settingsButton.title = "Cannot reach CAGE. Open connection settings.";
            settingsButton.setAttribute("aria-label", "CAGE connection settings");
            settingsButton.addEventListener("click", event => {
                if (!event.isTrusted) return;
                event.preventDefault();
                event.stopPropagation();
                showSettings(true);
            });
            element.after(settingsButton);
        }
        return;
    }
    if (element.nextElementSibling?.matches(".ex-cage-name-offline")) element.nextElementSibling.remove();
    const artists = results?.artists ?? [];
    if (artists.length === 0) {
        debuglog(`No CAGE artist "${artistName}", rule "${options.ruleName}"`);
        return;
    }
    for (const artist of artists) {
        await addCageMatches($(element), {
            artist_accounts: artist.accounts || [],
            unsorted_accounts: [],
        }, options);
    }
}

/** @type {(css:string) => CSSStyleSheet} */
const makeStyleSheetMemoized = _.memoize((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    return sheet;
});

/**
 * Universal method to add a content as Shadow DOM
 * @param {JQuery} $target Container for the Shadow DOM
 * @param {JQuery} $content The Shadow DOM content
 * @param {string} css The Shadow DOM CSS
 */
function attachShadow ($target, $content, css) {
    // Return if the target already have shadow
    if ($target.prop("shadowRoot")) return;

    if (_.isFunction(document.body.attachShadow)) {
        const shadowRoot = $target.get(0).attachShadow({ mode: "open" });
        $(shadowRoot).append($content);
        if ("adoptedStyleSheets" in shadowRoot) {
            try {
                shadowRoot.adoptedStyleSheets = [makeStyleSheetMemoized(css)];
                return;
            } catch { /* empty */ }
        }
        GM_addElement(/** @type {any} */(shadowRoot), "style", { textContent: css });
    } else {
        $target.empty().append($content, `<style>${css}</style>`);
    }
}

/**
 * Get a color similar to the background under the element and theme type
 * @param {JQuery} $element The target element
 * @returns {{ theme:"dark"|"light", adjustedColor:string}}
 */
function chooseBackgroundColorScheme ($element) {
    const TRANSPARENT_COLOR = "rgba(0, 0, 0, 0)";
    // Halfway between white/black in the RGB scheme
    const MIDDLE_LUMINOSITY = 128;

    // Get background colors of all parent elements with a nontransparent background color
    const backgroundColors = _.compact($element.parents().addBack()
        .get()
        .map((el) => $(el).css("background-color"))
        .filter((color) => color !== TRANSPARENT_COLOR)
        .reverse()
        .map((color) => color.match(/\d+(\.\d+)?/g)));
    // Calculate summary color and get RGB channels
    let colorChannels = backgroundColors.shift()?.map(Number) ?? [255, 255, 255];
    for (const channels of backgroundColors) {
        // If there is no transparency
        if (colorChannels[3] === 1) break;
        const [r1, g1, b1, al1 = 1] = colorChannels;
        const [r2, g2, b2, al2 = 1] = channels.map(Number);
        colorChannels = [
            r1 * al1 * (1 - al2) + r2 * al2,
            g1 * al1 * (1 - al2) + g2 * al2,
            b1 * al1 * (1 - al2) + b2 * al2,
            al1 * (1 - al2) + al2,
        ];
    }
    // Drop alpha channel
    colorChannels.length = 3;
    const medianLuminosity = (Math.max(...colorChannels) + Math.min(...colorChannels)) / 2;
    const adjustedChannels = colorChannels.map((color) => {
        const colorScale = (color - MIDDLE_LUMINOSITY) / MIDDLE_LUMINOSITY; // To range [-1..+1]
        return Math.round(
            (Math.abs(colorScale) ** 0.7)            // "Move" value away from 0 which equal to 128
            * Math.sign(colorScale)                  // Get original sign back
            * MIDDLE_LUMINOSITY + MIDDLE_LUMINOSITY, // Get back to the RGB range [0..255]
        );
    });
    const adjustedColor = `rgb(${adjustedChannels.join(", ")})`;
    const theme = (medianLuminosity < MIDDLE_LUMINOSITY ? "dark" : "light");
    return {
        theme,
        adjustedColor,
    };
}

function showSettings (focusConnection = false) {
    const existing = document.querySelector("#ex-cage-ui-settings");
    if (existing) {
        existing.shadowRoot?.querySelector('[name="cage_api_url"]')?.focus();
        return;
    }
    /**
     * Generate input for a setting
     * @param {typeof SETTINGS_SCHEMA[number]} setting
     */
    function settingToInput (setting) {
        const value = SETTINGS.get(setting.name);
        switch (setting.type) {
            case "number":
                return noIndents/* HTML */`
                    <input type="number"
                           min="0"
                           value="${value}"
                           name="${setting.name}"
                    />
                `;
            case "list": {
                const options = Object
                    .entries(setting.values)
                    .map(([val, descr]) => noIndents/* HTML */`
                        <option value="${val}" ${val === value ? "selected" : ""}>
                            ${descr}
                        </option>
                    `)
                    .join("");

                return noIndents/* HTML */`
                    <select name="${setting.name}">
                        ${options}
                    </select>
                `;
            }
            case "text": {
                const commonValues = setting.name === "cage_api_url"
                    ? [setting.defValue, "http://localhost:8094"]
                    : [];
                const optionsHtml = commonValues
                    .filter((val, index, arr) => arr.indexOf(val) === index)
                    .map((val) => `<option value="${_.escape(val)}"></option>`)
                    .join("");
                return noIndents/* HTML */`
                    <input type="text"
                           value="${_.escape(String(value))}"
                           name="${setting.name}"
                           list="${setting.name}-options"
                           placeholder="${_.escape(String(setting.defValue))}"
                    />
                    ${optionsHtml ? `<datalist id="${setting.name}-options">${optionsHtml}</datalist>` : ""}
                `;
            }
            case "boolean":
                return noIndents/* HTML */`
                    <input type="checkbox"
                           ${value ? "checked" : ""}
                           name="${setting.name}"
                    />
                `;
            default:
                // @ts-expect-error - here `type` is `never`
                console.error(`[Cage Helper]: Unsupported type ${setting.type}`);
                return "";
        }
    }

    const $shadowContainer = $("<div id=ex-cage-ui-settings>").appendTo("body");

    function closeSettings () {
        $shadowContainer.remove();
        $(document).off("keydown", closeSettingsOnEscape);
    }

    /** @param {JQuery.Event} ev */
    function closeSettingsOnEscape (ev) {
        if (ev.key === "Escape" && !ev.altKey && !ev.ctrlKey && !ev.shiftKey) {
            closeSettings();
            return false;
        }
        return true;
    }

    const styles = /* CSS */`
        #ui-settings {
            width: 100vw;
            height: 100vh;
            background: rgba(0,0,0,0.25);
            display: flex;
            align-items: center;
            justify-content: center;
            position: relative;
            z-index: 3100000;
        }
        #ui-settings.tip-dark {
            background: rgba(0,0,0,0.75);
        }
        .container {
            font-family: Verdana, Helvetica, sans-serif;
            padding: 20px;
            display: grid;
            grid-template-columns: 300px 1fr;
            grid-gap: 10px;
            font-size: 12px;
        }
        .tip-light .container {
            background-color: #fff;
            color: #222;
        }
        .tip-dark .container {
            background-color: #222;
            color: #fff;
        }
        .container div:nth-of-type(even) {
            display: flex;
            flex-direction: column-reverse;
        }
        .container h2 {
            grid-column: span 2;
            margin: auto;
        }
        input[type="button"] {
            margin: 0 5px;
        }
    `;
    const $settings = $(noIndents/* HTML */`
        <div id="ui-settings">
            <div class="container">
                <h2>The Cage Helper settings</h2>
                ${SETTINGS_SCHEMA
                    .map((setting) => noIndents/* HTML */`
                        <div>${setting.descr}:</div>
                        <div>${settingToInput(setting)}</div>
                    `)
                    .join("")
                }
                <h2>
                    <input class="cancel" type="button" value="Cancel" />
                    <input class="refresh-page"
                           type="button"
                           value="Refresh page to apply changes"
                           disabled />
                </h2>
            </div>
        </div>
    `);

    $settings.click((ev) => {
        if ($(ev.target).is("#ui-settings")) closeSettings();
    });
    $settings.find("input[type='text'], input[type='number'], input[type='checkbox'], select").change((ev) => (
        $settings.find(".refresh-page").removeAttr("disabled")
    ));
    $settings.find(".refresh-page").click((ev) => {
        const apiInput = $settings.find('[name="cage_api_url"]')[0];
        const api = cageHttpUrl(apiInput.value);
        if (!api || api.search || api.hash) {
            apiInput.setCustomValidity("Enter an HTTP or HTTPS base URL, without a query or fragment.");
            apiInput.reportValidity();
            apiInput.addEventListener("input", () => apiInput.setCustomValidity(""), { once: true });
            return;
        }
        $settings.find("input[type='text'], input[type='number'], input[type='checkbox'], select").each((i, el) => {
            const $input = $(el);
            let value = null;
            if ($input.is("select")) {
                value = $input.val();
            } else if (/** @type {string} */($input.prop("type")) === "number") {
                value = Number($input.val());
            } else if (/** @type {string} */($input.prop("type")) === "checkbox") {
                value = $input.prop("checked");
            } else if (/** @type {string} */($input.prop("type")) === "text") {
                value = String($input.val() || "").trim();
            } else {
                return;
            }
            SETTINGS.set($input.prop("name"), value);
        });
        closeSettings();
        window.location.reload();
    });
    $settings.find(".cancel").click(closeSettings);
    $(document).keydown(closeSettingsOnEscape);

    const { theme } = chooseBackgroundColorScheme($("body"));
    $settings.addClass(`tip-${theme}`);

    attachShadow($shadowContainer, $settings, styles);
    if (focusConnection === true) $settings.find('[name="cage_api_url"]')[0]?.focus();
}

const cageNotices = new Set();
const cageNoticeAnchors = new WeakMap();
const cageNoticeLatest = new WeakMap();
function cageNoticeAnchor(anchor, fallback = null) {
    return { anchor, fallback, rect: anchor?.getBoundingClientRect?.() };
}
function showMessage (msg, source, state = "info", duration = 2700) {
    if (!msg || !document.body) return () => {};
    const spot = source && Object.hasOwn(source, "rect") ? source : cageNoticeAnchor(source);
    const previous = spot.anchor && cageNoticeAnchors.get(spot.anchor);
    previous?.remove();
    const token = {};
    if (spot.anchor) cageNoticeLatest.set(spot.anchor, token);
    while (cageNotices.size >= 4) cageNotices.values().next().value.remove();
    const el = document.createElement("div");
    el.className = "ex-cage-notice";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.append(el);
    let timer, cleanup, removed = false;
    const position = () => {
        const anchor = spot.anchor?.isConnected && spot.anchor.getClientRects().length ? spot.anchor : spot.fallback?.isConnected && spot.fallback.getClientRects().length ? spot.fallback : null;
        const rect = anchor?.getBoundingClientRect() || spot.rect;
        const x = rect?.left ?? innerWidth - el.offsetWidth - 16;
        const below = (rect?.bottom ?? innerHeight - el.offsetHeight - 24) + 7;
        const y = below + el.offsetHeight <= innerHeight - 8 ? below : (rect?.top ?? innerHeight - 12) - el.offsetHeight - 7;
        el.style.left = `${Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8))}px`;
        el.style.top = `${Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8))}px`;
    };
    const notice = { remove() {
        if (removed) return;
        removed = true;
        clearTimeout(timer); clearTimeout(cleanup);
        window.removeEventListener("scroll", position, true);
        window.removeEventListener("resize", position);
        el.remove(); cageNotices.delete(notice);
        if (spot.anchor && cageNoticeAnchors.get(spot.anchor) === notice) cageNoticeAnchors.delete(spot.anchor);
    } };
    if (spot.anchor) cageNoticeAnchors.set(spot.anchor, notice);
    cageNotices.add(notice);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    function update(text, kind = "info", ms = 2700) {
        if (removed) {
            if (!spot.anchor || cageNoticeLatest.get(spot.anchor) === token) showMessage(text, spot, kind, ms);
            return;
        }
        clearTimeout(timer); clearTimeout(cleanup);
        el.dataset.kind = kind;
        el.classList.remove("is-fading");
        el.textContent = text;
        position();
        timer = setTimeout(() => {
            el.classList.add("is-fading");
            cleanup = setTimeout(notice.remove, 220);
        }, ms);
    }
    update(msg, state, duration);
    return update;
}

/**
 * Light/dark theme switching:
 * artstation - dark only
 * bcy - light only?
 * deviantart - body.theme-dark/theme-light
 * hentai-foundry - dark only?
 * nico seiga - light only
 * nijie - css file, full reload
 * pawoo - body.theme-default/?
 * pixiv - html[data-theme=default/dark]
 * tinami - light only?
 * twitter, tweetdeck - body[style] + body[data-nightmode=true/false]
 * saucenao - dark only
 * @param {HTMLElement} elem The element that contains theme info
 * @param {string} attr The attribute name with the theme info
 * @param {(el:HTMLElement) => string} themeExtractor Theme getter
 */
function watchSiteTheme (elem, attr, themeExtractor) {
    /** @type {string} */
    let theme;
    function updateTheme () {
        const newTheme = themeExtractor(elem);
        if (newTheme === theme) return;
        theme = newTheme;
        $(":root").removeClass("cage-helper-theme-dark cage-helper-theme-light cage-helper-theme-auto")
            .addClass(`tpt-${theme}`);
        debuglog(`theme changed to ${theme}`);
    }

    // eslint-disable-next-line unicorn/no-array-for-each
    new MutationObserver((mutations) => mutations.forEach(updateTheme))
        .observe(elem, {
            attributeFilter: [attr],
        });
    updateTheme();
}

/** @type {Array<[Query, (el: Node) => void]>} */
const mutationObserverQueries = [];

/**
 * @typedef {object} TranslationOptions
 * @prop {"tag" | "artist" | "artistByName"} mode Method of translating
 * @prop {string} ruleName Just a name of rule for translations
 * @prop {boolean} [asyncMode] Watch for new entries to translate, by default - no
 * @prop {string | null} [requiredAttributes] Required attributes on the element
 * @prop {string | ((el:HTMLElement) => boolean) | null} [predicate]
 *  Checks whether the element is translatable
 * @prop {(el:HTMLElement) => string | string[] | null} [toProfileUrl]
 *  Extracts the link to the profile from the element, by default - `href` from closest `<a>`
 * @prop {(el:HTMLElement) => string | null} [toTagName]
 *  Extracts the tag name from the element, by default - the element's text
 * @prop {TagPosition} [tagPosition]
 *  Methods for inserting and retrieving the tag element relatively to the
 *  matched element, by default it's `afterend`
 * @prop {string} [classes] Extra classes to add to the tag element
 * @prop {string} [css] General piece of CSS related to this rule
 * @prop {(($el:JQuery, options: Required<TranslationOptions>) => void) | null} [onadded]
 *  Handler for the added tag elements
 */
/** @typedef {Required<TranslationOptions>} TranslationOptionsFull */

/**
 * Add translations to the matched elements
 * @template {TranslationOptions["mode"]} T
 * @param {T} mode Method of translating the element
 * @param {string|HTMLElement} selector Simple selector of the translated element.
 *  Max example: `div.class#id[attr][attr2=val], *[attr3~="part"][attr4='val']`
 * @param {T extends "artist"
 *  ? Omit<TranslationOptions, "mode"|"toTagName">
 *  : Omit<TranslationOptions, "mode"|"toProfileUrl">
 * } [options] Extra options for translating
 */
function findAndTranslate (mode, selector, options) {
    if (mode === "tag") return; // Tag translation belongs to the separate userscript.
    /** @type {TranslationOptionsFull} */
    const fullOptions = {
        asyncMode: false,
        requiredAttributes: null,
        predicate: null,
        toProfileUrl: /** @type {(el:HTMLElement)=>any} */((el) => $(el).closest("a").prop("href")),
        toTagName: (el) => el.textContent,
        tagPosition: TAG_POSITIONS.afterend,
        classes: "",
        css: "",
        onadded: null,
        ruleName: "<not provided>",
        mode,
        ...options,
    };

    const canTranslate = (typeof fullOptions.predicate === "string")
        ? (/** @type {HTMLElement} */el) => el.matches(/** @type {string} */(fullOptions.predicate))
        : fullOptions.predicate ?? (() => true);

    const { translate, getData } = {
        artist: {
            translate: translateArtistByURL,
            getData: fullOptions.toProfileUrl,
        },
        artistByName: {
            translate: translateArtistByName,
            getData: fullOptions.toTagName,
        },
    }[mode];

    /** @param {Node} elem */
    const tryToTranslate = (elem) => {
        if (!(elem instanceof HTMLElement)) return;
        if (!canTranslate(elem)) return;
        const data = getData(elem);
        if (Array.isArray(data)) {
            // eslint-disable-next-line unicorn/no-array-for-each
            data.forEach((item) => translate(elem, item, fullOptions));
        } else if (data) {
            translate(elem, data, fullOptions);
        }
    };

    if (fullOptions.css) GM_addStyle(fullOptions.css);

    $(selector).each((i, elem) => tryToTranslate(elem));

    if (!fullOptions.asyncMode) return;

    /** @type {Query} */
    const query = { element: /** @type {string} */(selector) };
    if (fullOptions.requiredAttributes) query.elementAttributes = fullOptions.requiredAttributes;
    mutationObserverQueries.push([query, tryToTranslate]);
}

/**
 * Share MutationSummary (and the underling MutationObserver) between all the queries (rules)
 */
// eslint-disable-next-line sonarjs/cognitive-complexity
function startFindAndTranslate () {
    if (mutationObserverQueries.length === 0) return;
    new MutationSummary({
        rootNode: document.body,
        queries: mutationObserverQueries.map((arr) => arr[0]),
        callback: (summaries) => {
            // eslint-disable-next-line unicorn/no-for-loop
            for (let i = 0; i < summaries.length; i++) {
                const translate = mutationObserverQueries[i][1];
                const summary = summaries[i];
                for (const elem of summary.added) translate(elem);

                if (summary.attributeChanged) {
                    for (const elements of Object.values(summary.attributeChanged)) {
                        for (const elem of elements) translate(elem);
                    }
                }
            }
        },
    });
}

/**
 * Delete the tag element when the target element will change url (`href`)
 * @param {JQuery} $tag The tag to remove
 * @param {TranslationOptionsFull} options Translation options
 */
function deleteOnUrlChange ($tag, options) {
    const $container = options.tagPosition.getTagContainer($tag);
    const watcher = new MutationObserver((mutations) => {
        if (mutations.some((mutation) => mutation.attributeName === "href")) {
            $tag.remove();
            watcher.disconnect();
        }
    });
    watcher.observe($container[0], { attributes: true });
}

/**
 * When the tag is inside another <a>, prevents soft navigation by the outer link
 * @param {JQuery} $el
 */
const preventSiteNavigation = ($el) => $el.click((ev) => ev.stopPropagation());

/**
 * Find and get link in child elements
 * @param {HTMLElement} el The parent element
 * @returns {string}
 */
function linkInChildren (el) {
    return $(el).find("a").prop("href");
}

/* https://twitter.com/search?q=%23ガルパン版深夜のお絵描き60分一本勝負 */
/* #艦これ版深夜のお絵描き60分一本勝負 search query for TweetDeck */
const COMMON_HASHTAG_REGEXPS = [
    /生誕祭\d*$/,
    /誕生祭\d*$/,
    /版もうひとつの深夜の真剣お絵描き60分一本勝負(?:_\d+$|$)/,
    /版深夜の真剣お絵描き60分一本勝負(?:_\d+$|$)/,
    /深夜の真剣お絵描き60分一本勝負(?:_\d+$|$)/,
    /版深夜のお絵描き60分一本勝負(?:_\d+$|$)/,
    /版真剣お絵描き60分一本勝負(?:_\d+$|$)/,
    /版真剣お絵描き60分一本勝(?:_\d+$|$)/,
    /版お絵描き60分一本勝負(?:_\d+$|$)/,
];
/**
 * Get tag name without common prefixes or suffixes
 * @param {HTMLElement} el The target element
 */
const getNormalizedHashtagName = (el) => {
    const tagName = el.textContent;
    // eslint-disable-next-line no-restricted-syntax
    for (const regexp of COMMON_HASHTAG_REGEXPS) {
        const normalizedTagName = tagName?.replace(regexp, "") ?? null;
        if (normalizedTagName !== tagName) {
            if (normalizedTagName !== "") {
                return normalizedTagName;
            }
            break;
        }
    }
    return tagName;
};

/**
 * Normalize profile url for soc.net. like Mastodon or Misskey
 * @param {HTMLElement} el The target element
 */
const getNormalizedDecentralizedSocNetUrl = (el) => {
    const fullName = el.textContent?.trim() ?? "";

    // eslint-disable-next-line max-len
    const [, name, host = window.location.host] = matchMemoized(fullName, /^@(\w+)(?:@([\w.-]+))?$/) || [];

    return name ? `https://${host}/@${name}` : null;
};

function initializePixiv () {
    watchSiteTheme(document.documentElement, "data-theme", (html) => {
        switch (html.dataset.theme) {
            case "dark": return "dark";
            case "default": return "light";
            default: return "auto";
        }
    });

    // To remove something like `50000users入り`, e.g. here https://www.pixiv.net/en/artworks/68318104
    /** @param {HTMLElement} el */
    const getNormalizedTagName = (el) => el.textContent?.replace(/\d+users入り$/, "") ?? null;

    // https://dic.pixiv.net/a/東方

    // Tags on work pages: https://www.pixiv.net/en/artworks/66475847

    // Main tag on search pages: https://www.pixiv.net/en/tags/%E6%9D%B1%E6%96%B9project/artworks

    // Tags in box:
    // Search page: https://www.pixiv.net/en/tags/%E6%9D%B1%E6%96%B9project/artworks
    // The index page: https://www.pixiv.net/ https://www.pixiv.net/en/
    // Artist profile: https://www.pixiv.net/en/users/104471/illustrations

    // Popular tags on the index page: https://www.pixiv.net/ https://www.pixiv.net/en/

    // Ranking of artists on the index page: https://www.pixiv.net/ https://www.pixiv.net/en/
    findAndTranslate("artist", "a", {
        // eslint-disable-next-line max-len
        predicate: "[data-ga4-label=ranking_link]+div>div>div:first-child>div:last-child>div>a:last-child",
        requiredAttributes: "href",
        tagPosition: TAG_POSITIONS.afterend,
        asyncMode: true,
        classes: "inline pointer-events-auto",
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='ranking artist of day'] {
                text-shadow: 0 0 3px #000;
            }
        `,
        ruleName: "ranking artist of day",
        onadded: deleteOnUrlChange,
    });

    // Illust author aside https://www.pixiv.net/en/artworks/66475847
    // Illust author below https://www.pixiv.net/en/artworks/66475847
    findAndTranslate("artist", "a", {
        predicate: "main+aside>section>h2>div>div>a, main>section h2>div>div>a",
        requiredAttributes: "href",
        tagPosition: {
            insertTag: ($container, $elem) => $container.closest("h2").prepend($elem),
            findTag: ($container) => $container.closest("h2").find(TAG_SELECTOR),
            getTagContainer: ($elem) => $elem.parent().find("div>div>a"),
        },
        asyncMode: true,
        onadded: deleteOnUrlChange,
        css: /* CSS */`
            /* Locate artist tag without triggering native tooltip */
            main>section h2:not(#id),
            main+aside>section>h2:not(#id) {
                display: flex;
                flex-direction: column-reverse;
                align-items: flex-start;
            }
            main>section h2>.ex-cage-ui-artist-tag+:not(.ex-cage-ui-artist-tag),
            main+aside>section>h2>.ex-cage-ui-artist-tag+:not(.ex-cage-ui-artist-tag) {
                pointer-events: none;
            }
            main>section h2>.ex-cage-ui-artist-tag+div>a,
            main>section h2>.ex-cage-ui-artist-tag+div>div>*,
            main+aside>section>h2>.ex-cage-ui-artist-tag+div>div>*,
            main+aside>section>h2>.ex-cage-ui-artist-tag+div>a {
                pointer-events: all;
            }
            main>section h2>.ex-cage-ui-artist-tag+div>::after,
            main+aside>section>h2>.ex-cage-ui-artist-tag+div>::after {
                content: "";
                height: 18px;
            }
            main>section h2>.ex-cage-ui-artist-tag+.ex-cage-ui-artist-tag+div>::after,
            main+aside>section>h2>.ex-cage-ui-artist-tag+.ex-cage-ui-artist-tag+div>::after {
                height: 30px;
            }
            main>section h2 .ex-cage-ui-artist-tag,
            main+aside>section>h2 .ex-cage-ui-artist-tag {
                margin-left: 50px;
                height: 0;
                position: relative;
                top: -24px;
            }
            main>section h2 .ex-cage-ui-artist-tag + .ex-cage-ui-artist-tag,
            main+aside>section>h2 .ex-cage-ui-artist-tag + .ex-cage-ui-artist-tag {
                top: -38px;
            }
            main section h2+button {
                margin-left: 8px;
            }
        `,
        ruleName: "illust artist",
    });

    // Related work's artists https://www.pixiv.net/en/artworks/66475847
    // New search pages: https://www.pixiv.net/en/tags/%E6%9D%B1%E6%96%B9project/artworks
    // Bookmarks: https://www.pixiv.net/en/users/29310/bookmarks/artworks
    // Thumbs on the index page: https://www.pixiv.net/ https://www.pixiv.net/en/
    // Posts of followed artists: https://www.pixiv.net/bookmark_new_illust.php
    findAndTranslate("artist", "a", {
        // eslint-disable-next-line max-len
        predicate: "section :is(ul>*>div,ul>*>div>div)>div:last-child>div[aria-haspopup]>a:last-child",
        tagPosition: TAG_POSITIONS.afterParent,
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='artist below illust thumb'] {
                margin-left: 6px;
                max-width: 100%;
                overflow: hidden;
                text-overflow: ellipsis;
                /* Fix artist tag overflowing */
                ul>*>div>div:last-child:has(>&) {
                    flex-direction: column;
                    align-items: flex-start;
                }
            }
        `,
        ruleName: "artist below illust thumb",
    });

    // Artist profile pages: https://www.pixiv.net/en/users/29310, https://www.pixiv.net/en/users/104471/illustrations
    const normalizePageUrl = () => `https://www.pixiv.net/en/users/${safeMatchMemoized(window.location.pathname, /\d+/)}`;
    findAndTranslate("artist", "h1", {
        predicate: (el) => !!safeMatchMemoized(window.location.pathname, /^(\/en)?\/users\/\d+/),
        toProfileUrl: normalizePageUrl,
        asyncMode: true,
        css: /* CSS */`
            /**
             * Locate the artist tag between the artist name and
             * followers count because there can be "premium" and
             * "accepting requests" labels to the right of the artist name
             */
            #__next div:has(> h1 + .ex-cage-ui-artist-tag):not(:has(p)) {
                display: grid;
                grid-gap: 4px;
                grid-auto-rows: 16px;
                grid-template-columns: auto auto 1fr;
                justify-items: start;
                .ex-cage-ui-artist-tag {
                    grid-row-start: 2;
                }
            }
            form div:has(> h1 + .ex-cage-ui-artist-tag) {
                flex-direction: column;
                h1 {
                    display: contents;
                    > :last-child {
                        order: 1
                    }
                }
                .ex-cage-ui-artist-tag {
                    translate: 0 -10px;
                }
                button {
                    order: -1;
                    align-self: flex-end;
                }
            }
        `,
        ruleName: "artist profile",
    });

    // Deleted artist profile: https://www.pixiv.net/en/users/1843825
    // findAndTranslate("artist", "h1", {
    //     predicate: "#root>div>div>div>h1",
    //     asyncMode: true,
    //     // Trigger only on profile page
    //     toProfileUrl: () => (safeMatchMemoized(window.location.pathname, /^\/(en\/)?users/)
    //         ? normalizePageUrl()
    //         : ""),
    //     tagPosition: TAG_POSITIONS.beforebegin,
    //     ruleName: "deleted artist profile",
    // });

    // Ranking pages: https://www.pixiv.net/ranking.php?mode=original
    findAndTranslate("artist", "a.user-container.ui-profile-popup", {
        asyncMode: true,
        ruleName: "ranking artist",
    });

    // Artist info modern popup
    findAndTranslate("artist", "a[class][data-gtm-value]", {
        predicate: "div[open] a+a",
        asyncMode: true,
        ruleName: "artist info modern popup",
    });

    // Artist info old popup
    findAndTranslate("artist", "a.user-name", {
        classes: "inline",
        asyncMode: true,
        ruleName: "artist info old popup",
    });

    // Section of recommended artists on the index page:
    // https://www.pixiv.net/ https://www.pixiv.net/en/
    findAndTranslate("artist", "a", {
        predicate: "[data-ga4-label=home_recommend]>div>div>div>[aria-haspopup]>div>a+div>a",
        tagPosition: TAG_POSITIONS.afterend,
        asyncMode: true,
        ruleName: "recommended artist",
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename="recommended artist"] {
                line-height: 0;
            }
        `,
    });

    // Sidebar of recommended artists on the index page:
    // https://www.pixiv.net/ https://www.pixiv.net/en/
    findAndTranslate("artist", "a", {
        predicate: "section>div>div>.sticky [aria-haspopup]>a:first-child+div>a",
        tagPosition: TAG_POSITIONS.afterend,
        asyncMode: true,
        ruleName: "recommended artist sidebar",
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename="recommended artist sidebar"] {
                line-height: 0;
            }
        `,
    });

    // Winners of a contest
    // https://www.pixiv.net/contest/touhoulostword
    findAndTranslate("artist", ".user-info>a>span.user-name", {
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "contest winner",
    });

    // Participants of a contest
    // https://www.pixiv.net/contest/touhoulostword
    findAndTranslate("artist", "a", {
        predicate: "._user-icon-container>a",
        tagPosition: TAG_POSITIONS.afterend,
        classes: "inline",
        asyncMode: true,
        ruleName: "contest participant",
    });
}

function initializeNijie () {
    // http://nijie.info/view.php?id=208491
    findAndTranslate("artist", "#pro .user_icon .name, .popup_member > a, #login_illust_detail a", {
        classes: "inline",
        ruleName: "artist",
    });

    // https://nijie.info/view.php?id=325606
    findAndTranslate("artist", "#dojin_left > .right > :first-child > a", {
        classes: "inline",
        ruleName: "dojin artist",
    });

    // http://nijie.info/view.php?id=208491

    // https://nijie.info/dic/seiten/d/東方
    
}

function initializeTinami () {
    // http://www.tinami.com/view/1165789

    // Triggers on http://www.tinami.com/creator/profile/10262
    findAndTranslate("artist", "div.cre_name h1", {
        toProfileUrl: (el) => window.location.href,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "artist profile",
    });

    // Triggers on http://www.tinami.com/view/934323
    findAndTranslate("artist", "p:has(>a[href^='/creator/profile/'])", {
        toProfileUrl: linkInChildren,
        ruleName: "illust artist",
    });
}

function initializeNicoSeiga () {
    // http://seiga.nicovideo.jp/tag/艦これ

    // http://seiga.nicovideo.jp/seiga/im7741859

    // http://seiga.nicovideo.jp/user/illust/14767435
    findAndTranslate("artist", ".user_info h1 a", {
        classes: "inline",
        css: /* CSS */`
            .im_head_bar .inner .user ul .user_link .ex-cage-ui-artist-tag a {
                display: inline-block;
                border: none;
                background: none;
                padding: 0;
            }
        `,
        ruleName: "illust artist",
    });

    // http://seiga.nicovideo.jp/user/illust/14767435
    findAndTranslate("artist", "div.lg_txt_illust:has(strong)", {
        classes: "inline",
        tagPosition: TAG_POSITIONS.beforeend,
        toProfileUrl: () => $("a:has(.pankuzu_suffix)").prop("href"),
        ruleName: "illust artist anon",
    });

    // http://seiga.nicovideo.jp/seiga/im7741859
    findAndTranslate("artist", ".user_link > a .user_name", {
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "artist profile",
    });
}

function initializeDeviantArt () {
    watchSiteTheme(document.body, "class", (body) => (
        body.classList.contains("theme-dark") ? "dark" : "light"
    ));

    // Profile page
    // https://www.deviantart.com/adsouto
    findAndTranslate("artist", "h1", {
        toProfileUrl: linkInChildren,
        predicate: "h1:has(>a.user-link)",
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag {
                font-weight: bold;
            }
            .ex-cage-ui-artist-tag[rulename='artist profile'] {
                margin-top: -10px;
            }
        `,
        ruleName: "artist profile",
    });

    // Post page
    // https://www.deviantart.com/koyorin/art/Ruby-570526828
    findAndTranslate("artist", "a.user-link", {
        toProfileUrl: (a) => /** @type {HTMLAnchorElement} */(a).href.replace("/gallery", ""),
        predicate: "main>*>:nth-child(3) :nth-child(2) > a.user-link:not(:has(img))",
        requiredAttributes: "href",
        tagPosition: TAG_POSITIONS.afterParent,
        asyncMode: true,
        onadded: deleteOnUrlChange,
        classes: "inline",
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='illust artist'] {
                margin-left: -0.5em;
            }
            .ex-cage-ui-artist-tag[rulename='illust artist'] + button {
                margin-left: 1em;
            }
        `,
        ruleName: "illust artist",
    });

    // Popup card
    findAndTranslate("artist", "a.user-link", {
        predicate: "body > .popper-portal a.user-link:not(:has(img))",
        asyncMode: true,
        classes: "cage-helper-theme-light",
        ruleName: "artist popup",
    });

}

function initializeHentaiFoundry () {
    // Posts on https://www.hentai-foundry.com/user/DrGraevling/profile
    findAndTranslate("artist", ".galleryViewTable .thumb_square > a:nth-child(4)", {
        classes: "inline",
        ruleName: "thumb artist",
    });

    // Profile tab https://www.hentai-foundry.com/user/DrGraevling/profile
    findAndTranslate("artist", ".breadcrumbs a:contains('Users') + span", {
        toProfileUrl: () => window.location.href,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "main profile tab",
    });

    // Other tabs https://www.hentai-foundry.com/pictures/user/DrGraevling
    findAndTranslate("artist", ".breadcrumbs a[href^='/user/']", {
        classes: "inline",
        ruleName: "sub-profile tab",
    });
}

function initializeTwitter () {
    watchSiteTheme(document.body, "style", (body) => (
        chooseBackgroundColorScheme($(body)).theme
    ));

    GM_addStyle(/* CSS */`
        .ex-cage-ui-artist-tag {
            font-family: system-ui, -apple-system, BlinkMacSystemFont,
                "Segoe UI", Roboto, Ubuntu, "Helvetica Neue", sans-serif;
        }
    `);

    // Tags https://twitter.com/mugosatomi/status/1173231575959363584

    // Floating name of a channel https://twitter.com/mugosatomi
    const URLfromLocation = () => (
        `https://twitter.com${safeMatchMemoized(window.location.pathname, /\/\w+/)}`
    );
    const channelNameSelector = "div[data-testid='primaryColumn']>div>:first-child h2>div>div>div";
    // X can expose several matching divs and reuse the same heading during navigation.
    // Keep one CAGE-owned slot for the active header, independent of other userscripts.
    let headerAnchor = null;
    let headerKey = "";
    function updateChannelHeader () {
        const element = document.querySelector(channelNameSelector);
        const url = element ? URLfromLocation() : "";
        const key = url ? getCageProfileUrlKey(url) : "";
        const currentSlot = headerAnchor && cageProfileSlots.get(headerAnchor)?.get(headerKey);
        if (element === headerAnchor && key === headerKey && currentSlot?.isConnected) return;
        if (currentSlot) {
            cageWatchedBadges.delete(currentSlot);
            currentSlot.remove();
            cageProfileSlots.get(headerAnchor)?.delete(headerKey);
        }
        headerAnchor = element;
        headerKey = key;
        if (!element || !key) return;
        findAndTranslate("artist", element, {
            toProfileUrl: () => url,
            classes: "inline",
            ruleName: "channel header 1",
            isCurrent: () => headerAnchor === element && headerKey === key
                && getCageProfileUrlKey(URLfromLocation()) === key,
        });
    }
    let headerUpdateQueued = false;
    function scheduleHeaderUpdate () {
        if (headerUpdateQueued) return;
        headerUpdateQueued = true;
        requestAnimationFrame(() => {
            headerUpdateQueued = false;
            updateChannelHeader();
        });
    }
    new MutationObserver(scheduleHeaderUpdate).observe(document.body, {
        childList: true, subtree: true, characterData: true,
    });
    window.addEventListener("popstate", scheduleHeaderUpdate);
    updateChannelHeader();

    // Deleted channel https://twitter.com/6o2_iii
    findAndTranslate("artist", "span.r-qvutc0", {
        predicate: `[data-testid="emptyState"] div.r-1vr29t4 > .r-qvutc0:not(:empty)`,
        toProfileUrl: URLfromLocation,
        classes: "inline",
        asyncMode: true,
        ruleName: "delete artist profile",
    });

    // Tweet, expanded tweet, comment authors, "in this photo", people in sidebar
    // https://twitter.com/mugosatomi/status/1173231575959363584
    // https://twitter.com/Merryweatherey/status/1029008151411023872/media_tags
    findAndTranslate("artist", "div.r-1wbh5a2.r-18u37iz", {
        predicate: `div:has(>div>a.r-1wbh5a2[tabindex])`,
        toProfileUrl: linkInChildren,
        asyncMode: true,
        classes: "inline",
        css: /* CSS */`
            /* "in this photo", people in sidebar */
            [data-testid='UserCell'] .ex-cage-ui-artist-tag {
                display: block;
                margin-left: 0;
            }
        `,
        ruleName: "tweet/comment author",
    });

    // Quoted tweets https://twitter.com/Murata_Range/status/1108340994557140997
    findAndTranslate("artist", "div.r-1wvb978", {
        predicate: "[data-testid=User-Name] [tabindex]:not([role]) > div",
        toProfileUrl: (el) => `https://twitter.com/${el.textContent?.slice(1)}`,
        asyncMode: true,
        classes: "inline",
        css: /* CSS */`
            [data-testid=User-Name] [tabindex]:not([role]) {
                flex-direction: row;
            }
        `,
        ruleName: "quoted tweet author",
    });

    // User card info
    findAndTranslate("artist", "a", {
        predicate: "div.r-nsbfu8 a + div a",
        tagPosition: TAG_POSITIONS.afterParent,
        asyncMode: true,
        ruleName: "artist popup",
    });
}

function initializeArtStation () {
    /** @param {string|null} ref */
    const getArtistName = (ref) => {
        if (!ref) return "";
        if (ref.startsWith("/")) {
            const word = ref.match(/[\w-]+/i);
            if (word) return word[0];
        } else if (ref.startsWith("https://www")) {
            const word = ref.match(/artstation\.com\/([\w-]+)/i);
            if (word) return word[1];
        } else if (ref.startsWith("https://")) {
            const word = ref.match(/\/\/([\w-]+)\.artstation\.com/i);
            if (word) return word[1];
        }
        return "";
    };

    /** @param {HTMLElement} el */
    function toFullURL (el) {
        let artistName = getArtistName(el.getAttribute("href"))
             || getArtistName(window.location.href);
        if (artistName === "artwork") artistName = "";
        if (!artistName) {
            return "";
        }

        return `https://www.artstation.com/${artistName}`;
    }

    // https://www.artstation.com/jubi
    // https://www.artstation.com/jubi/*
    findAndTranslate("artist", "h1", {
        predicate: ".user-info > h1",
        toProfileUrl: toFullURL,
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='artist profile'] {
                margin: -8px 0 2px;
            }
        `,
        ruleName: "artist profile",
        // The artist name is removed when the profile page is a bit scrolled
        onadded: ($tag) => {
            const h1 = $tag.prev().get(0);
            const container = $tag.parent().get(0);
            new MutationObserver((_, observer) => {
                if (!container.contains(h1)) {
                    $tag.remove();
                    observer.disconnect();
                }
            }).observe(container, { childList: true });
        },
    });

    // https://www.artstation.com/artwork/0X40zG
    findAndTranslate("artist", "h3", {
        predicate: ".project-author-name > h3:has(a)",
        tagPosition: TAG_POSITIONS.afterend,
        toProfileUrl: linkInChildren,
        asyncMode: true,
        ruleName: "illust artist",
    });

    // Hover card
    findAndTranslate("artist", "a", {
        requiredAttributes: "href",
        predicate: (el) => el.matches(".hover-card-name > a:first-child"),
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='artist popup'] {
                font-size: 12pt;
                margin-top: -10px;
            }
        `,
        ruleName: "artist popup",
    });

    // https://www.artstation.com/jubi/following
    // https://www.artstation.com/jubi/followers
    findAndTranslate("artist", "h3.user-name", {
        asyncMode: true,
        classes: "inline",
        ruleName: "artist followers",
    });

    // Default personal websites:
    // https://jubi.artstation.com/
    // https://anninosart.artstation.com/
    // Customized personal websites:
    // https://inawong.artstation.com/
    // https://kastep.artstation.com/
    // https://tinadraw.artstation.com/
    // https://dylan-kowalski.artstation.com/
    findAndTranslate("artist", ".site-title a", {
        toProfileUrl: toFullURL,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='personal sites'] {
                font-size: 12pt;
                line-height: 100%;
                margin-top: -10px;
            }
            .ex-cage-ui-artist-tag[rulename='personal sites'] a {
                font-size: 12pt;
            }
        `,
        ruleName: "personal sites",
    });
}

function initializeSauceNAO () {
    $(".resulttitle, .resultcontentcolumn")
        .contents()
        .filter((i, el) => el.nodeType === 3) // Get text nodes
        .replaceWith(function fn () {
            return $(this)
                .text()
                .split(", ")
                .map((str) => `<span class="target">${str}</span>`)
                .join(", ");
        });

    // https://saucenao.com/search.php?db=999&url=http%3A%2F%2Fmedibangpaint.com%2Fwp-content%2Fuploads%2F2015%2F05%2Fgallerylist-04.jpg
    // https://saucenao.com/search.php?db=999&url=http%3A%2F%2Fpastyle.net%2FPLFG-0001_MelangelicTone%2Fimage%2Fartwork_MelangelicTone.jpg
    findAndTranslate("artist", [
        "strong:contains('Member:')+a",
        "strong:contains('Author:')+a",
        "strong:contains('Twitter:')+a",
        "strong:contains('User ID:')+a",
    ].join(","), {
        classes: "inline",
        ruleName: "artist by link",
        toProfileUrl: (el) => {
            const a = /** @type {HTMLAnchorElement} */(el);
            if (!a.href.startsWith("https://twitter.com/")) return a.href;
            return [
                `https://twitter.com/${a.textContent?.slice(1)}`,
                `https://twitter.com/intent/user?user_id=${a.href.match(/\d+/)?.[0]}`,
            ];
        },
    });

    findAndTranslate("artistByName", ".resulttitle .target", {
        tagPosition: TAG_POSITIONS.beforebegin,
        classes: "inline",
        css: /* CSS */`
            .ex-cage-ui-artist-tag + .target {
                display: none;
            }
        `,
        ruleName: "artist by name",
    });

}

function initializeMastodon () {
    watchSiteTheme(document.body, "class", (body) => (
        body.classList.contains("theme-default") ? "dark" : "light"
    ));

    GM_addStyle(/* CSS */`
        .ex-cage-ui-artist-tag {
            line-height: 100%;
        }
    `);

    // https://pawoo.net/@yamadorikodi
    // https://baraag.net/@casytay
    // artist name in channel header
    findAndTranslate("artist", "span", {
        predicate: ".account__header__tabs__name small span",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "artist profile",
        asyncMode: true,
    });

    // Post author, commenter
    // can include re-posted messages from other ActivityPub sites
    findAndTranslate("artist", "span.display-name__account", {
        predicate: "div.status span.display-name__account",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "post/comment author",
        asyncMode: true,
    });

    // Expanded post author
    // https://pawoo.net/@mayumani/102910946688187767
    findAndTranslate("artist", "span.display-name__account", {
        predicate: "div.detailed-status span.display-name__account",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "expanded post author",
        asyncMode: true,
    });

    // Cards of following users and followers
    // https://pawoo.net/@yamadorikodi/following
    findAndTranslate("artist", "span.display-name__account", {
        predicate: "div.account span.display-name__account",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        ruleName: "artist followers",
        asyncMode: true,
    });

    // Tags inside tweet
    // https://pawoo.net/@SilSinn9801/111354884652386567

    // Tags bar
    // https://baraag.net/@casytay/111370093922321621
    
}

function initializeTweetDeck () {
    watchSiteTheme(document.body, "data-nightmode", (body) => (
        body.dataset.nightmode === "true" ? "dark" : "light"
    ));

    GM_addStyle(/* CSS */`
        .tweet .ex-cage-ui-artist-tag {
            flex-grow: 100;
        }
    `);
    // https://tweetdeck.twitter.com/

    // User card info
    findAndTranslate("artist", "p.username", {
        asyncMode: true,
        ruleName: "artist info",
    });

    // Tweet authors and comments
    findAndTranslate("artist", "a.account-link", {
        predicate: "a:has(.username)",
        asyncMode: true,
        classes: "inline",
        ruleName: "tweet/comment author",
    });
}

function initializePixivFanbox () {
    /** @param {string} userNick */
    const getPixivLink = async (userNick) => {
        // Use direct query
        const resp = await fetch(`https://api.fanbox.cc/creator.get?creatorId=${userNick}`)
            .then((r) => r.json());
        return `https://www.pixiv.net/users/${resp.body.user.userId}`;
    };
    const getPixivLinkMemoized = _.memoize(getPixivLink);

    /**
     * @param {Omit<TranslationOptions, "mode">} options
     * @param {HTMLElement} el
     */
    const addPixivTranslation = (options, el) => {
        const url = new URL(el.closest("a")?.href ?? window.location.href);
        const userNick = url.host === "www.fanbox.cc"
            ? url.pathname.match(/[\w-]+/)?.[0]
            : url.host.match(/[\w-]+/)?.[0];
        if (!userNick) return null;
        getPixivLinkMemoized(userNick)
            .then((pixivLink) => findAndTranslate("artist", el, {
                ...options,
                toProfileUrl: () => pixivLink,
            }));
        // Allow to translate artist by fanbox link
        return url.origin;
    };

    // https://agahari.fanbox.cc/
    // channel header
    findAndTranslate("artist", "a", {
        predicate: "h1 > a",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            classes: "inline",
            ruleName: "channel header pixiv",
        }),
        classes: "inline",
        ruleName: "channel header fanbox",
    });

    // Creators on the index page https://www.fanbox.cc/
    findAndTranslate("artist", "div", {
        predicate: "div[class^=Creator__Name]",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            classes: "inline",
            ruleName: "find creator index pixiv",
        }),
        ruleName: "find creator index",
        css: /* CSS */`
            div[class^=Creator__Name] {
                margin: -6px;
            }
        `,
    });

    // Find more creators https://www.fanbox.cc/creators/find
    findAndTranslate("artist", "a", {
        predicate: "a[class^=styled__UserNameText]",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            classes: "inline",
            ruleName: "find creator more pixiv",
        }),
        ruleName: "find creator more",
        classes: "inline",
    });

    // Front page - supported creators list
    findAndTranslate("artist", "div", {
        predicate: "div[class^=PlanOnlyUserInfo__UserName]",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            tagPosition: TAG_POSITIONS.beforeend,
            ruleName: "supported pixiv",
        }),
        tagPosition: TAG_POSITIONS.beforeend,
        css: /* CSS */`
            div[class^=PlanOnlyUserInfo__UserName]:has(.ex-cage-ui-artist-tag) {
                line-height: 20px !important;
            }
        `,
        ruleName: "supported fanbox",
    });

    // Front page - feed
    findAndTranslate("artist", "div", {
        predicate: "div[class^=PostItem__UserName]",
        asyncMode: true,
        toProfileUrl: addPixivTranslation.bind(null, {
            classes: "inline",
            tagPosition: TAG_POSITIONS.beforeend,
            ruleName: "post pixiv",
        }),
        classes: "inline",
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "post fanbox",
    });

    // https://morinohon.fanbox.cc/posts/5055514
    // post tags

    // https://morinohon.fanbox.cc/tags/ブレイブソード×ブレイズソウル
    // searched tag
    
}

function initializeMisskey () {
    // Hashtags
    // https://misskey.io/tags/ブルアカ
    // https://misskey.art/tags/ブルアカ
    // https://misskey.design/tags/ブルアカ

    // Artist name in floating header
    // https://misskey.io/@ixy194
    // https://misskey.art/@Igiroitsu
    // https://misskey.design/@milcho1129
    // https://misskey.art/@ixy194@misskey.io
    // But not on note's page:
    // https://misskey.io/notes/9bxaf592x6
    // https://misskey.art/notes/9em92xdrid
    // https://misskey.design/notes/9eh5y6d2rz
    findAndTranslate("artist", ".xpJo5", {
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        css: /* CSS */`
            .ex-cage-ui-artist-tag[rulename='artist header'] {
                font-size: .8em;
                font-weight: 400;
            }
        `,
        ruleName: "artist header",
    });

    // Artist name in profile
    findAndTranslate("artist", "span", {
        predicate: ".username > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        ruleName: "artist profile",
    });

    // Artist name in note
    findAndTranslate("artist", "span", {
        predicate: ".x1TBL > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        classes: "inline",
        ruleName: "artist note",
    });

    // Artist name in note comment
    findAndTranslate("artist", "span", {
        predicate: ".xBLVI > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        classes: "inline",
        ruleName: "artist note comment",
    });

    // Artist name in popup
    // (hover profile picture)
    findAndTranslate("artist", "span", {
        predicate: ".x8X77 > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        ruleName: "artist popup",
    });

    // Artist name in re-notes/reactions
    // (re-notes/reactions tabs under a note)
    findAndTranslate("artist", "span", {
        predicate: ".xsb3x > span:first-child",
        toProfileUrl: getNormalizedDecentralizedSocNetUrl,
        asyncMode: true,
        ruleName: "artist re-note",
    });
}

function initializeFantia () {
    // Artist name on profile/work page
    // https://fantia.jp/fanclubs/15340
    // https://fantia.jp/posts/2032060
    findAndTranslate("artist", "h1.fanclub-name", {
        toProfileUrl: linkInChildren,
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        asyncMode: false,
        ruleName: "artist header",
    });

    // Artist name on work cards
    // https://fantia.jp/ (投稿, 商品, コミッション tabs)
    findAndTranslate("artist", "a", {
        predicate: (el) => (
            el.matches(".module-author > a:first-of-type") && !!el.getAttribute("href")
        ),
        requiredAttributes: "href",
        tagPosition: {
            insertTag: ($container, $elem) => $container.prev().append($elem),
            findTag: ($container) => $container.prev().has(TAG_SELECTOR),
            getTagContainer: ($elem) => $elem.parent(".module-author").next(".module-author>a"),
        },
        asyncMode: true,
        css: /* CSS */`
            .module-author {
                display: flex;
                align-items: center;
            }
            .module-author .fanclub-name {
                line-height: unset !important;
            }
            .module-author .ex-cage-ui-artist-tag {
                font-size: 85%;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .module-author .ex-cage-ui-artist-tag a {
                position: relative;
                z-index: 1000;
            }
        `,
        ruleName: "artist card",
    });

    // All the tags
    // https://fantia.jp/posts/2032060
    
}

function initializeSkeb () {
    // Artist name on profile page
    // https://skeb.jp/@coconeeeco
    findAndTranslate("artist", "div.title", {
        predicate: "div.hero-foot div.title:first-child",
        asyncMode: true,
        classes: "inline title is-5",
        onadded: preventSiteNavigation,
        ruleName: "artist profile page",
    });

    // Artist name on work page
    // https://skeb.jp/@coconeeeco/works/34
    findAndTranslate("artist", "div.subtitle", {
        predicate: "div.image-column + div.column div.title + div.subtitle",
        asyncMode: true,
        classes: "subtitle is-7",
        onadded: preventSiteNavigation,
        ruleName: "artist work page",
    });

    // Artists on index page
    // https://skeb.jp/
    findAndTranslate("artist", "div.user-card-screen-name", {
        asyncMode: true,
        classes: "subtitle is-7",
        onadded: preventSiteNavigation,
        ruleName: "artist index page",
    });
}

function initializeCiEn () {
    const getNormalizedUrl = (/** @type {HTMLElement} */ el) => {
        const a = /** @type {HTMLAnchorElement} */(el);
        return `https://ci-en.net/creator/${safeMatchMemoized(a.href, /\/creator\/(\d+)/, 1)}`;
    };

    // Artist name
    // In profile: https://ci-en.dlsite.com/creator/4126
    // In article: https://ci-en.dlsite.com/creator/4126/article/1035340
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-grid-account-name .e-title > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterend,
        classes: "inline",
        ruleName: "artist profile",
    });

    // Artist in article card by followed artists
    // https://ci-en.dlsite.com/mypage
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-card-article .c-card-content .e-title > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterParent,
        ruleName: "artist article card",
    });

    // Artist in article card in ranking
    // https://ci-en.dlsite.com/mypage
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-card-article-ranking .c-card-article-ranking-name .l-media-content > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterend,
        ruleName: "artist article ranking card",
    });

    // Artist in artist card in artist recommendations
    // https://ci-en.dlsite.com/mypage
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-card-creator .c-card-header .e-title > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterParent,
        ruleName: "artist creator card",
    });

    // Artist in artist card in artist ranking
    // https://ci-en.dlsite.com/mypage
    // https://ci-en.dlsite.com/ranking/creators/daily?categoryId=1
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".c-card-creator-archives .c-card-creator-archives-name .e-title > a",
        toProfileUrl: getNormalizedUrl,
        tagPosition: TAG_POSITIONS.afterParent,
        ruleName: "artist creator ranking card",
    });

    // Tags in article
    // https://ci-en.dlsite.com/creator/4126/article/1035340

    // Tags in sidebar
    // https://ci-en.dlsite.com/creator/4126/article/1035340
    
}

function initializeBluesky () {
    const toProfileUrl = (/** @type {HTMLElement} */ el) => `https://bsky.app/profile/${(el.textContent ?? "")
        .replace(/^[\s\u202A-\u202C]*@/, "")
        .replace(/[\s\u202A-\u202C]*$/, "")}`;

    // Hashtag in post
    // https://bsky.app/profile/yitsunemelody.bsky.social/post/3l6y6kk5t6t26

    // Artist tag in header
    // https://bsky.app/profile/iktd13.bsky.social
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "div[data-testid='profileView'] > :first-child > :first-child > :first-child > :nth-child(2) > :nth-child(2) > div:nth-child(2)",
        tagPosition: TAG_POSITIONS.afterend,
        toProfileUrl,
        ruleName: "artist profile",
    });

    // Post/reply author
    // https://bsky.app
    // https://bsky.app/profile/iktd13.bsky.social
    // https://bsky.app/profile/kanikamadayo.bsky.social/post/3l6pnkjfnhq2b
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: "a[href^='/profile/'][aria-label]+a[href^='/profile/']",
        classes: "inline",
        toProfileUrl,
        ruleName: "artist post",
    });

    // Artist tag in feed
    // https://bsky.app
    // https://bsky.app/profile/iktd13.bsky.social
    findAndTranslate("artist", "div", {
        asyncMode: true,
        predicate: "main~div[style*='position: absolute'] div+a > div > :nth-child(2)",
        toProfileUrl,
        ruleName: "artist popup",
    });

    // Artist tag in thread root
    // https://bsky.app/profile/ixy.bsky.social/post/3l6up3iiokn2i
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "div[data-testid^='postThreadItem-by-'] > :first-child > a > :first-child > :first-child > :first-child > :last-child",
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        toProfileUrl,
        ruleName: "artist post thread root",
    });

    // Artist tag in search autocomplete
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "a[data-testid^='searchAutoCompleteResult-'] div:nth-child(2) > div:nth-child(2):not(:has(*))",
        toProfileUrl,
        ruleName: "artist search autocomplete",
    });

    // Artist tag in people search results
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "div[style*='display: flex'] a[href^='/profile/'][role='link'] div:nth-child(2) > div:nth-child(2):not(:has(*))",
        toProfileUrl,
        ruleName: "people search result",
    });

    // Artist tag in followers and following
    // https://bsky.app/profile/emistations.bsky.social/follows
    findAndTranslate("artist", "div", {
        asyncMode: true,
        // eslint-disable-next-line max-len
        predicate: "div[style*='display: flex'] div:is([data-testid='profileFollowsScreen'], [data-testid='profileFollowersScreen']) a > :first-child > :nth-child(2) > :nth-child(2)",
        toProfileUrl,
        ruleName: "people search result",
    });
}

function initializeWeibo () {
    watchSiteTheme(document.documentElement, "data-theme", (html) => {
        switch (html.dataset.theme) {
            case "dark": return "dark";
            case "light": return "light";
            default: return "auto";
        }
    });

    const url = (/** @type {string} */ id) => (id ? `https://www.weibo.com/u/${id}` : "");

    // Profile page
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "div", {
        asyncMode: true,
        predicate: "div[class^='ProfileHeader_name_']",
        toProfileUrl: (el) => url(safeMatchMemoized(
            $(el).parent().parent().nextAll("a")
                .prop("href"),
            /to_uid=(\d+)/,
            1,
        )),
        classes: "inline",
        ruleName: "artist profile",
    });

    // feed post, post page
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: "article header a[href^='/u/']:not([aria-label])",
        classes: "inline",
        ruleName: "artist post",
    });

    // feed re-post
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: "article header a[href^='/n/']",
        toProfileUrl: (el) => url(safeMatchMemoized(
            $(el).parent().next().find("a")
                .prop("href"),
            /\d+/,
        )),
        classes: "inline",
        ruleName: "artist re-post",
        css: /* CSS */`[rulename="artist re-post"] { margin-right: 1ch }`,
    });

    // user popup
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".popcard > :first-child > :first-child a[class*='PopCard_']",
        toProfileUrl: (el) => url(safeMatchMemoized(
            $(el).parents(".popcard").find("a[href^='/u/page/follow/']").prop("href"),
            /\d+/,
        )),
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        css: /* CSS */`[rulename="artist popup"] { text-shadow: 0 0 5px black }`,
        ruleName: "artist popup",
    });

    // post comment
    // https://www.weibo.com/7500749495/Pg5a5oHtp
    findAndTranslate("artist", "a[usercard][to]", {
        asyncMode: true,
        predicate: "#scroller a",
        classes: "inline",
        ruleName: "post commenter",
    });

    // post tag
    // https://www.weibo.com/7500749495/Pg2WWBzUr

    // recommended user on sidebar
    // https://www.weibo.com/u/7500749495
    findAndTranslate("artist", "a", {
        asyncMode: true,
        predicate: ".wbpro-side[page='profileRecom'] a + div > a:first-child",
        onadded: preventSiteNavigation,
        css: /* CSS */`[rulename="sidebar user"] { font-size: 13px }`,
        ruleName: "sidebar user",
    });
}

function initializeWeiboMobile () {
    const url = (/** @type {string} */ id) => (id ? `https://www.weibo.com/u/${id}` : "");

    // Profile page
    // https://m.weibo.cn/u/7500749495
    findAndTranslate("artist", "span.txt-shadow", {
        asyncMode: true,
        predicate: ".profile-cover .mod-fil-n span",
        toProfileUrl: () => url(safeMatchMemoized(window.location.pathname, /\d+/)),
        classes: "inline txt-shadow",
        ruleName: "artist profile",
    });

    // feed post
    // https://m.weibo.cn/u/7500749495
    findAndTranslate("artist", "h3", {
        asyncMode: true,
        predicate: "a:not([href]) > h3",
        toProfileUrl: (el) => {
            let node = el.parentElement;
            let id;
            // eslint-disable-next-line no-underscore-dangle, max-len, no-cond-assign
            while (node && !(id = /** @type {any} */ (node).__vue__?._data?.carddata?.mblog?.user?.id)) {
                node = node.parentElement;
            }
            if (!node || !id) return null;
            return url(id);
        },
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        onadded: preventSiteNavigation,
        ruleName: "feed post",
    });

    // post page
    // https://m.weibo.cn/detail/5138330935886987
    findAndTranslate("artist", "h3", {
        asyncMode: true,
        predicate: "[href^='/profile/'] > h3",
        toProfileUrl: (el) => url(
            safeMatchMemoized(/** @type {HTMLAnchorElement} */ (el.parentElement).href, /\d+/),
        ),
        tagPosition: TAG_POSITIONS.beforeend,
        classes: "inline",
        onadded: preventSiteNavigation,
        ruleName: "post author",
    });

    // post tag
    // https://m.weibo.cn/detail/5138330935886987

    // post commenter
    // https://m.weibo.cn/detail/5138330935886987
    findAndTranslate("artist", "h4", {
        asyncMode: true,
        predicate: ".comment-content .card-main h4",
        toProfileUrl: (el) => {
            let node = el.parentElement;
            let id;
            // eslint-disable-next-line no-underscore-dangle, max-len, no-cond-assign
            while (node && !(id = /** @type {any} */ (node).__vue__?._props?.item?.user?.id)) {
                node = node.parentElement;
            }
            if (!node || !id) return null;
            return url(id);
        },
        classes: "inline",
        ruleName: "post commenter",
    });
}

function initializeXiaohongshu () {
    // Tags in post

    // Artist tag in post preview
    findAndTranslate("artist", "span.name", {
        asyncMode: true,
        predicate: ".note-item .author span.name",
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "artist note card",
    });

    // Artist tag in post
    findAndTranslate("artist", "span.username", {
        asyncMode: true,
        predicate: ".note-container .author-container span.username",
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "artist note",
    });

    // Artist tag in profile
    findAndTranslate("artist", "div.user-name", {
        asyncMode: true,
        predicate: ".user div.user-name",
        toProfileUrl: (el) => window.location.href,
        tagPosition: TAG_POSITIONS.beforeend,
        ruleName: "artist profile",
    });
}

function initializeReddit () {
    const getRedditUserName = (/** @type {string} */ href) => {
        const { pathname, hostname } = new URL(href);
        if (!hostname.endsWith("reddit.com")) return "";
        return safeMatchMemoized(pathname, /^\/(?:user|u)\/([\w-]+)\/?$/, 1);
    };

    const getRedditSubredditName = (/** @type {string} */ href) => {
        const { pathname, hostname } = new URL(href);
        if (!hostname.endsWith("reddit.com")) return "";
        return safeMatchMemoized(pathname, /^\/r\/([^/]+)\/?$/, 1);
    };

    const toProfileUrl = (/** @type {HTMLElement} */ el) => {
        const username = getRedditUserName(/** @type {HTMLAnchorElement} */(el).href);
        return username ? `https://www.reddit.com/user/${username}` : null;
    };

    // User links in posts/comments and profile listings.
    findAndTranslate("artist", "a[href]", {
        asyncMode: true,
        predicate: (el) => !!getRedditUserName(/** @type {HTMLAnchorElement} */(el).href),
        toProfileUrl,
        classes: "inline",
        ruleName: "artist user link",
    });

    // Subreddit links.
    
}

const CAGE_INLINE_HOSTS = new Set(["artstation.com", "baraag.net", "bsky.app", "ci-en.dlsite.com", "ci-en.net", "deviantart.com", "dic.pixiv.net", "fanbox.cc", "fantia.jp", "hentai-foundry.com", "m.weibo.cn", "misskey.art", "misskey.design", "misskey.io", "mobile.twitter.com", "nijie.info", "pawoo.net", "reddit.com", "saucenao.com", "seiga.nicovideo.jp", "skeb.jp", "tweetdeck.twitter.com", "twitter.com", "www.pixiv.net", "www.tinami.com", "www.weibo.com", "www.xiaohongshu.com", "x.com"]);
const CAGE_INLINE_SUFFIXES = ["artstation.com", "fanbox.cc", "reddit.com"];
const cageHostIs = (host, base) => host === base || host.endsWith(`.${base}`);

function cageGenericProfile (value) {
    const url = cageHttpUrl(value);
    if (!url) return null;
    const h = url.hostname;
    const p = url.pathname;
    const host = (...names) => names.some(name => cageHostIs(h, name));
    const pick = pattern => p.match(pattern)?.[0];
    let path;
    let keepQuery = false;
    if (host("tiktok.com")) path = pick(/^\/@[\w.-]+(?=\/|$)/);
    else if (/^(?:www\.)?(?:kemono|coomer|nekohouse|pawchive)\.(?:su|party|cr|st|com|net|org|cc|to|me|io)$/i.test(h)) {
        path = pick(/^\/[\w-]+\/user\/[\w.:%@-]+(?=\/|$)/);
    } else if (host("newgrounds.com") && !["www.newgrounds.com", "newgrounds.com"].includes(h)) {
        if (["art", "audio", "uploads", "img", "static", "games", "www"].includes(h.split(".")[0])) return null;
        path = "/";
    } else if (host("tumblr.com")) {
        if (["tumblr.com", "www.tumblr.com"].includes(h)) {
            path = pick(/^\/[\w-]+(?=\/|$)/);
            if (/^\/(?:dashboard|explore|login|register|search|tagged|settings|inbox|following|likes|new|blog|privacy|policy|about|help|communities|reblog|following|directory)$/i.test(path || "")) return null;
        } else if (/^[\w-]+\.tumblr\.com$/.test(h) && !/^(?:assets|static|media|support|help|staff)\./.test(h)) path = "/";
    } else if (host("patreon.com")) {
        path = pick(/^\/(?:c|m)\/[\w.-]+(?=\/|$)/);
        if (!path && /^\/user\/?$/.test(p) && /^\d+$/.test(url.searchParams.get("u") || "")) {
            path = "/user";
            url.search = `?u=${url.searchParams.get("u")}`;
            keepQuery = true;
        }
        if (!path) {
            path = pick(/^\/[\w-]+(?=\/(?:home|posts|membership|about)(?:\/|$)|\/?$)/);
            if (/^\/(?:home|posts|login|signup|create|settings|user|explore|search|messages|policy|about|help|pricing|product|shop|c|m)$/i.test(path || "")) return null;
        }
    } else if (host("discord.com", "discordapp.com")) path = pick(/^\/channels\/@me\/\d+(?=\/|$)/);
    else if (host("poipiku.com")) path = pick(/^\/\d+(?=\/|$)/);
    else if (host("xfolio.jp")) path = pick(/^\/(?:[a-z]{2}\/)?portfolio\/[\w.-]+(?=\/|$)/);
    else if (host("flickr.com")) path = pick(/^\/(?:people|photos)\/[\w.@-]+(?=\/|$)/);
    else if (host("redgifs.com")) path = pick(/^\/users\/[\w.-]+(?=\/|$)/);
    else if (host("pornhub.com")) path = pick(/^\/(?:model|pornstar|user)\/[\w.-]+(?=\/|$)/);
    else if (host("xhamster.com")) path = pick(/^\/users\/[\w.-]+(?=\/|$)/);
    else if (host("xvideos.com")) path = pick(/^\/(?:profiles|pornstars|channels)\/[\w.-]+(?=\/|$)/);
    else if (host("instagram.com")) {
        path = pick(/^\/[\w.]+(?=\/(?:reels|tagged)(?:\/|$)|\/?$)/);
        if (/^\/(?:p|tv|reel|reels|stories|explore|accounts|direct|about|legal|api|developer|web)$/i.test(path || "")) return null;
    } else if (host("youtube.com")) {
        path = pick(/^\/(?:@[^/]+|(?:channel|c|user)\/[\w.-]+)(?=\/|$)/);
        const playlist = url.searchParams.get("list");
        if (!path && /^\/playlist\/?$/.test(p) && /^[\w-]+$/.test(playlist || "")) {
            path = "/playlist";
            url.search = `?list=${playlist}`;
            keepQuery = true;
        }
    } else if (host("pixiv.me")) path = pick(/^\/[^/]+(?=\/?$)/);
    else if (host("pixiv.net")) path = pick(/^\/(?:[a-z]{2}\/)?(?:fanbox\/creator|users)\/\d+(?=\/|$)/);
    else if (host("deviantart.com") && !h.startsWith("www.")) {
        path = h === "deviantart.com" ? pick(/^\/[\w-]+(?=\/?$)/) : "/";
    } else if (host("twitter.com", "x.com")) {
        path = pick(/^\/(?:i\/user\/\d+|[\w]{1,15})(?=\/|$)/);
        if (/^\/(?:i|home|explore|search|notifications|messages|settings|compose|intent|login|signup|tos|privacy|hashtag)$/i.test(path || "")) return null;
    } else if (/^(?:mastodon\.(?:social|online|art|world)|mstdn\.jp|misskey\.[\w-]+|baraag\.net|pawoo\.net)$/.test(h)) {
        path = pick(/^\/(?:@[^/]+|users\/[\w-]+)(?=\/|$)/);
    }
    if (!path) return null;
    url.pathname = path;
    url.hash = "";
    if (!keepQuery) url.search = "";
    return url.href;
}

function cageInlineProfile (value) {
    const url = cageHttpUrl(value);
    if (!url) return null;
    const h = url.hostname, p = url.pathname;
    let path;
    const get = pattern => p.match(pattern)?.[0];
    if (cageHostIs(h, "x.com") || cageHostIs(h, "twitter.com")) {
        if (!/^\/(?:i\/user\/\d+|\w{1,15})(?:\/(?:media|with_replies|highlights|articles|likes))?\/?$/.test(p)) return null;
        return cageGenericProfile(url.href);
    }
    if (cageHostIs(h, "pixiv.net")) {
        path = get(/^\/(?:[a-z]{2}\/)?(?:fanbox\/creator|users)\/\d+(?=\/|$)/);
        if (!path || !/^\/?(?:artworks|illustrations|manga|bookmarks|novels)?\/?$/.test(p.slice(path.length))) return null;
    } else if (cageHostIs(h, "fanbox.cc")) {
        path = get(/^\/@[\w.-]+(?=\/?$)/);
        if (!path && /^[\w-]+\.fanbox\.cc$/.test(h) && h !== "www.fanbox.cc" && /^\/(?:posts|plans|about)?\/?$/.test(p)) path = "/";
    } else if (h === "bsky.app") path = get(/^\/profile\/[^/]+(?=(?:\/(?:media|replies|likes|feeds|lists))?\/?$)/);
    else if (cageHostIs(h, "reddit.com")) {
        const id = p.match(/^\/(?:user|u)\/([\w-]+)(?:\/(?:submitted|comments|overview))?\/?$/i)?.[1];
        if (id) return `https://www.reddit.com/user/${id}`;
    } else if (h === "fantia.jp") path = get(/^\/fanclubs\/\d+(?=\/?$)/);
    else if (h === "www.deviantart.com" || h === "deviantart.com") {
        path = get(/^\/[\w-]+(?=(?:\/(?:gallery|about|posts|favourites))?\/?$)/);
        if (/^\/(?:watch|daily-deviations|topic|search|join|login|shop|forums|users|collections)$/i.test(path || "")) return null;
    } else if (cageHostIs(h, "artstation.com")) {
        if (/^[\w-]+\.artstation\.com$/.test(h) && h !== "www.artstation.com" && /^\/(?:portfolio|about)?\/?$/.test(p)) path = "/";
        else if (h === "www.artstation.com") {
            path = get(/^\/[\w-]+(?=\/?$)/);
            if (/^\/(?:artwork|projects|marketplace|learning|jobs|search|community|prints|blogs|about|login)$/i.test(path || "")) return null;
        }
    } else if (h === "skeb.jp") path = get(/^\/@[\w.-]+(?=\/?$)/);
    else if (/^(?:misskey\.[\w-]+|baraag\.net|pawoo\.net)$/.test(h)) path = get(/^\/(?:@[^/]+|users\/[\w-]+)(?=\/?$)/);
    else if (h === "nijie.info" && p === "/members.php" && /^\d+$/.test(url.searchParams.get("id") || "")) return `${url.origin}${p}?id=${url.searchParams.get("id")}`;
    else if (h === "www.hentai-foundry.com") path = get(/^\/user\/[\w-]+(?=\/(?:profile|pictures|stories)\/?$|\/?$)/);
    else if (h === "ci-en.net" || h === "ci-en.dlsite.com") path = get(/^\/creator\/\d+(?=\/?$)/);
    else if (h === "www.xiaohongshu.com") path = get(/^\/user\/profile\/[\w]+(?=\/?$)/);
    else if (h === "www.weibo.com" || h === "m.weibo.cn") path = get(/^\/(?:u\/\d+|profile\/\d+)(?=\/?$)/);
    else if (h === "www.tinami.com") path = get(/^\/profile\/\d+(?=\/?$)/);
    else if (h === "seiga.nicovideo.jp") path = get(/^\/user\/illust\/\d+(?=\/?$)/);
    if (!path) return null;
    return url.origin + path;
}

const CAGE_PANEL_POSITION_KEY = "cage-floating-panel-position-v1";
const cageRecentAttachments = new Set();
let cageRecentPanel;
function cagePanelPosition(panel, saved = GM_getValue(CAGE_PANEL_POSITION_KEY, null)) {
    const pin = saved && ["left", "right"].includes(saved.horizontal) && ["top", "bottom"].includes(saved.vertical)
        && Number.isFinite(saved.x) && Number.isFinite(saved.y)
        ? saved : { horizontal: "right", vertical: "bottom", x: 16, y: 18 };
    const margin = (value, space) => Math.max(0, Math.min(value, space));
    Object.assign(panel.style, {left: "auto", right: "auto", top: "auto", bottom: "auto"});
    panel.style[pin.horizontal] = `${margin(pin.x, innerWidth - panel.offsetWidth)}px`;
    panel.style[pin.vertical] = `${margin(pin.y, innerHeight - panel.offsetHeight)}px`;
}
function cagePinForRect(rect, width, height) {
    const right = width - rect.right, bottom = height - rect.bottom;
    return {
        horizontal: rect.left <= right ? "left" : "right",
        vertical: rect.top <= bottom ? "top" : "bottom",
        x: Math.max(0, Math.round(Math.min(rect.left, right))),
        y: Math.max(0, Math.round(Math.min(rect.top, bottom))),
    };
}
function cageMakePanelDraggable(panel, handle) {
    let drag;
    const move = (x, y) => {
        panel.style.right = panel.style.bottom = "auto";
        panel.style.left = `${Math.max(0, Math.min(x, innerWidth - panel.offsetWidth))}px`;
        panel.style.top = `${Math.max(0, Math.min(y, innerHeight - panel.offsetHeight))}px`;
    };
    handle.addEventListener("pointerdown", event => {
        if (!event.isTrusted || event.button !== 0 || !event.isPrimary) return;
        event.preventDefault();
        const rect = panel.getBoundingClientRect();
        drag = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
        handle.setPointerCapture(event.pointerId);
        handle.classList.add("is-dragging");
    });
    handle.addEventListener("pointermove", event => {
        if (drag?.id === event.pointerId) move(event.clientX - drag.x, event.clientY - drag.y);
    });
    const finish = event => {
        if (drag?.id !== event.pointerId) return;
        drag = undefined;
        handle.classList.remove("is-dragging");
        if (event.type === "pointerup") {
            GM_setValue(CAGE_PANEL_POSITION_KEY, cagePinForRect(panel.getBoundingClientRect(), innerWidth, innerHeight));
        }
        cagePanelPosition(panel);
    };
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(type => handle.addEventListener(type, finish));
    handle.addEventListener("keydown", event => {
        if (!event.isTrusted || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const rect = panel.getBoundingClientRect();
        move(rect.left + (event.key === "ArrowRight" ? 12 : event.key === "ArrowLeft" ? -12 : 0),
             rect.top + (event.key === "ArrowDown" ? 12 : event.key === "ArrowUp" ? -12 : 0));
        GM_setValue(CAGE_PANEL_POSITION_KEY, cagePinForRect(panel.getBoundingClientRect(), innerWidth, innerHeight));
        cagePanelPosition(panel);
    });
}
window.addEventListener("resize", () => { if (cagePagePanel?.isConnected && !cagePagePanel.hidden && !cagePagePanel.querySelector(".is-dragging")) cagePanelPosition(cagePagePanel); });
function cageMountRecentArtists (profileUrl, container) {
    const link = cageUrlCandidates(profileUrl)[0];
    if (!link) return;
    const select = document.createElement("select");
    select.className = "ex-cage-recent-artists";
    select.setAttribute("aria-label", "Add to recent artists");
    select.append(new Option("Add to recent artists", "", true, true));
    select.options[0].disabled = true;
    const status = document.createElement("div");
    status.className = "ex-cage-recent-status";
    status.setAttribute("role", "status");
    container.append(select, status);
    const key = getCageProfileUrlKey(link);
    let owned, working = false, signature = "", updateId = 0;
    let options = new Map();
    const updateControls = () => {
        select.hidden = owned === true;
        select.disabled = working || owned !== false || !options.size;
        container.hidden = container.dataset.dismissed === "true"
            || (container.classList.contains("ex-cage-recent-only") && owned === true);
        if (!container.hidden && !container.querySelector(".is-dragging")) cagePanelPosition(container);
    };
    const panel = {
        key,
        update: async (fresh = false, supplied) => {
            if (!container.isConnected || cageRecentPanel !== panel) return;
            const id = ++updateId;
            if (supplied !== undefined || fresh || owned === undefined) {
                const result = supplied === undefined ? await findCageByUrl(link, fresh) : supplied;
                if (id !== updateId || !container.isConnected || cageRecentPanel !== panel) return;
                owned = result === null ? undefined : result.artist_accounts.length > 0;
            }
            const next = JSON.stringify(cageRecentArtists);
            if (signature !== next || !select.options.length) {
                signature = next;
                options = new Map(cageRecentArtists.map(artist => [artist.id, artist]));
                const placeholder = new Option("Add to recent artists", "", true, true);
                placeholder.disabled = true;
                select.replaceChildren(placeholder, ...[...options.values()].map(artist => new Option(
                    `${artist.name}${artist.accounts ? ` (${artist.accounts})` : ""}${Array.isArray(artist.activity) && artist.activity.length ? ` · ${artist.activity.join(", ")}` : ""}`, artist.id,
                )));
            }
            select.title = owned === undefined ? "Waiting for CAGE connection"
                : !options.size ? "No recently active artists in CAGE" : "Select an artist to add this account immediately";
            updateControls();
        },
    };
    cageRecentPanel = panel;
    updateControls();
    select.addEventListener("change", async event => {
        if (!event.isTrusted || working || select.disabled || container.hidden || cageRecentPanel !== panel) return;
        event.stopPropagation();
        const artist = options.get(select.value);
        select.value = "";
        if (!artist || !cageRecentArtists.some(item => item.id === artist.id && item.name === artist.name)) return;
        if (cageProfileActions.has(key) || cageRecentAttachments.has(key)) {
            status.textContent = "CAGE is already working on this account.";
            return;
        }
        working = true;
        cageRecentAttachments.add(key);
        status.textContent = "Adding account in CAGE…";
        updateControls();
        try {
            const response = await requestCageAction("artist/attach-account", { link, artist_id: artist.id }, 90_000, select, `Add to ${artist.name}`);
            if (response?.ok !== true) throw new Error("CAGE did not confirm the account was added.");
            clearCageCache(`url:${key}`);
            owned = true;
            status.textContent = "";
            cageAnnounceMatch();

        } catch (error) {
            status.textContent = `${error.message} Check CAGE before trying again.`;
            void panel.update(true);
        } finally {
            cageRecentAttachments.delete(key);
            working = false;
            updateControls();
        }
    });
    cageStartSync();
    void panel.update();
}

let cagePagePanel;
function cageShowPagePanel (profileUrl, fresh = false, recentOnly = false) {
    profileUrl = profileUrl ? cageUrlCandidates(profileUrl)[0] : null;
    if (!profileUrl) return;
    if (cagePagePanel?.dataset.url === profileUrl && !fresh) return;
    cagePagePanel?.remove();
    cagePagePanel = document.createElement("div");
    cagePagePanel.className = "ex-cage-page-panel";
    cagePagePanel.dataset.url = profileUrl;
    const header = document.createElement("div");
    header.className = "ex-cage-page-panel-header";
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "ex-cage-panel-drag";
    handle.textContent = "⠿ CAGE";
    handle.title = "Drag to move CAGE, or focus and use arrow keys";
    handle.setAttribute("aria-label", "Move CAGE panel with arrow keys or by dragging");
    const label = document.createElement("span");
    label.title = profileUrl;
    const close = document.createElement("button");
    close.type = "button";
    close.className = "ex-cage-panel-close";
    close.textContent = "×";
    close.title = "Hide CAGE on this page";
    close.setAttribute("aria-label", close.title);
    const current = cagePagePanel;
    close.addEventListener("click", event => {
        if (!event.isTrusted) return;
        current.dataset.dismissed = "true";
        current.hidden = true;
    });
    if (recentOnly) current.classList.add("ex-cage-recent-only");
    header.append(handle, label, close);
    current.append(header);
    document.body.append(current);
    cagePanelPosition(current);
    cageMakePanelDraggable(current, handle);
    void renderCageProfile(label, profileUrl, { ruleName: "CAGE page profile", noticeAnchor: fresh ? handle : undefined }, fresh).then(() => {
        if (current.isConnected && !current.hidden && !handle.classList.contains("is-dragging")) cagePanelPosition(current);
    });
    cageMountRecentArtists(profileUrl, cagePagePanel);
}

function cageWatchPageProfile (inline = false) {
    let href;
    const update = () => {
        if (location.href === href) return;
        href = location.href;
        const profile = inline ? cageInlineProfile(href) : cageGenericProfile(href);
        if (!profile) {
            cagePagePanel?.remove();
            cagePagePanel = null;
            cageRecentPanel = null;
        } else {
            cageShowPagePanel(profile, false, inline);
        }
    };
    update();
    setInterval(update, 800);
}

function cageInitStyles () {
    GM_addStyle(PROGRAM_CSS);
    GM_addStyle(TOOLTIP_CSS);
    GM_addStyle(`
        .ex-cage-page-panel { position:fixed; right:16px; bottom:18px; z-index:2147483000;
            padding:6px 9px; background:#24242b; color:#fff; border:1px solid #777;
            border-radius:8px; box-shadow:0 3px 15px #0006; font:13px system-ui,sans-serif; }
        .ex-cage-page-panel[hidden] { display:none !important; }
        .ex-cage-page-panel { box-sizing:border-box; width:max-content; max-width:calc(100vw - 8px); }
        .ex-cage-page-panel-header { display:flex; align-items:center; gap:6px; min-height:25px; padding-right:24px; }
        .ex-cage-panel-drag, .ex-cage-panel-close { appearance:none; background:none; border:0;
            color:inherit; font:inherit; padding:2px 3px; }
        .ex-cage-panel-drag { cursor:grab; touch-action:none; user-select:none; }
        .ex-cage-panel-drag.is-dragging { cursor:grabbing; }
        .ex-cage-panel-close { position:absolute; top:4px; right:5px; font-size:19px; line-height:20px; cursor:pointer; }
        .ex-cage-recent-artists { display:block; width:100%; max-width:min(310px,80vw); margin:4px 0 2px;
            padding:3px 6px; color:CanvasText; background:Canvas; border:1px solid #777; border-radius:4px; font:inherit; }
        .ex-cage-recent-artists[hidden] { display:none !important; }
        .ex-cage-recent-status { max-width:260px; overflow-wrap:anywhere; }
        .ex-cage-recent-status:not(:empty) { margin-top:4px; }
        .ex-cage-no-match-button[data-cage-state="offline"] { font-size:15px; }
    `);
    const { theme } = chooseBackgroundColorScheme($(document.body));
    $("html").addClass(`tpt-${theme}`);
    debuglog(`set ${theme} theme mode`);
}

function initialize () {
    let styled = false;
    const initStyles = () => {
        if (!styled) { cageInitStyles(); styled = true; }
    };
    GM_registerMenuCommand("CAGE connection settings", () => { initStyles(); showSettings(true); }, "S");
    GM_registerMenuCommand("Check current page in CAGE", () => {
        initStyles();
        const url = cageGenericProfile(location.href) || cageHttpUrl(location.href)?.href;
        cageShowPagePanel(url, true);
    });
    GM_registerMenuCommand("Check a profile URL in CAGE…", () => {
        const value = window.prompt("Enter the profile or creator URL to check in CAGE:", cageGenericProfile(location.href) || "");
        if (!value) return;
        const url = cageHttpUrl(value);
        if (!url) { window.alert("Enter a valid HTTP or HTTPS profile URL."); return; }
        initStyles();
        cageShowPagePanel(url.href, true);
    });
    const host = location.hostname;
    const inline = CAGE_INLINE_HOSTS.has(host) || CAGE_INLINE_SUFFIXES.some(suffix => cageHostIs(host, suffix));
    if (!inline) {
        // Unknown/custom websites stay inert until the user invokes one of the menu commands.
        const autoHosts = /(?:^|\.)(?:tiktok\.com|newgrounds\.com|tumblr\.com|patreon\.com|discord(?:app)?\.com|poipiku\.com|xfolio\.jp|flickr\.com|redgifs\.com|pornhub\.com|xhamster\.com|xvideos\.com|instagram\.com|youtube\.com|pixiv\.me|pixiv\.net|deviantart\.com|twitter\.com|x\.com|mastodon\.(?:social|online|art|world)|mstdn\.jp)$/;
        if (autoHosts.test(host) || /^(?:www\.)?(?:kemono|coomer|nekohouse|pawchive|misskey)\.[a-z]+$/.test(host)) {
            initStyles();
            cageWatchPageProfile();
        }
        return;
    }
    initStyles();

    switch (window.location.host) {
        case "baraag.net":              initializeMastodon();       break;
        case "bsky.app":                initializeBluesky();        break;
        case "ci-en.net":
        case "ci-en.dlsite.com":        initializeCiEn();           break;
        case "www.deviantart.com":      initializeDeviantArt();     break;
        case "fantia.jp":               initializeFantia();         break;
        case "www.hentai-foundry.com":  initializeHentaiFoundry();  break;
        case "misskey.art":
        case "misskey.design":
        case "misskey.io":              initializeMisskey();        break;
        case "nijie.info":              initializeNijie();          break;
        case "pawoo.net":               initializeMastodon();       break;
        case "dic.pixiv.net":
        case "www.pixiv.net":           initializePixiv();          break;
        case "saucenao.com":            initializeSauceNAO();       break;
        case "seiga.nicovideo.jp":      initializeNicoSeiga();      break;
        case "skeb.jp":                 initializeSkeb();           break;
        case "www.tinami.com":          initializeTinami();         break;
        case "reddit.com":
        case "www.reddit.com":          initializeReddit();         break;
        case "twitter.com":
        case "mobile.twitter.com":      initializeTwitter();        break;
        case "tweetdeck.twitter.com":   initializeTweetDeck();      break;
        case "www.weibo.com":           initializeWeibo();          break;
        case "m.weibo.cn":              initializeWeiboMobile();    break;
        case "x.com":                   initializeTwitter();        break;
        case "www.xiaohongshu.com":     initializeXiaohongshu();    break;
        default:
            if (window.location.host.endsWith("artstation.com")) {
                initializeArtStation();
            } else if (window.location.host.endsWith("fanbox.cc")) {
                initializePixivFanbox();
            } else if (window.location.host.endsWith("reddit.com")) {
                initializeReddit();
            } else {
                console.warn("[Cage Helper]: Unsupported domain", window.location.host);
            }
    }
    startFindAndTranslate();
    cageWatchPageProfile(true);

}

//------------------------
// Program execution start
//------------------------

initialize();
