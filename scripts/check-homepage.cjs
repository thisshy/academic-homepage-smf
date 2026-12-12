const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const file = name => pathToFileURL(path.join(__dirname, "..", name)).href;

async function checkHome(page, { motion, mobile, fallback = false }) {
  const report = await page.evaluate(async () => {
    const find = css => document.querySelector(css);
    const all = css => [...document.querySelectorAll(css)];
    const button = find(".play");
    const range = find(".track input");
    const initialLanguage = document.documentElement.lang;
    const state = {
      mobile: getComputedStyle(find(".menu")).display !== "none",
      fallback: find(".universe").classList.contains("static"),
      paused: button.classList.contains("paused"),
      portrait: find(".portrait").naturalWidth > 0,
      diagram: find("#diagram").width > 0,
      visibleBinary: find(".binary").getBoundingClientRect().top < innerHeight,
      papers: all(".paper").length,
      links: all(".paper").every(p => p.querySelector("a[href^='https://doi.org/']") && p.querySelector("a[href^='https://arxiv.org/']")),
      overflow: false,
      languages: [],
      topics: []
    };
    if (state.mobile) {
      find(".menu").click();
      state.menu = find("nav").getBoundingClientRect().height > 0;
      find(".menu").click();
    }
    if (!state.fallback) {
      find("[data-lang-switch=en]").click();
      state.stages = [350, 690, 880, 625].map(value => {
        range.value = value;
        range.dispatchEvent(new Event("input"));
        return find(".player-label").textContent;
      });
      state.scrubbed = button.classList.contains("paused") && range.valueAsNumber === 625;
      const wave = find(".chirp");
      const pixels = wave.getContext("2d").getImageData(0,0,wave.width,wave.height).data;
      state.chirp = pixels.some((v,i) => i % 4 === 3 && v > 0);
      button.click();
      state.resumed = !button.classList.contains("paused");
      button.click();
    }
    const hero = key => find('.player [data-effect="' + key + '"]');
    const research = key => find('.study [data-effect="' + key + '"]');
    const pressed = button => button.getAttribute("aria-pressed") === "true";
    const capture = () => {
      const {e,dz,r,plus,cross} = binaryModel.orbit(1.2);
      return {e,dz,r,plus,cross};
    };
    const position = range.value;
    const full = capture();
    research("precession").click();
    const eccentric = capture();
    hero("eccentricity").click();
    const circular = capture();
    if (pressed(hero("precession")) || pressed(research("eccentricity"))) throw Error("Switches out of sync");
    research("precession").click();
    const precessing = capture();
    hero("eccentricity").click();
    state.effects = full.e > 0 && full.dz !== 0 && eccentric.e > 0 && eccentric.dz === 0
      && circular.e === 0 && circular.dz === 0 && precessing.e === 0 && precessing.dz !== 0
      && eccentric.r !== circular.r && full.cross !== eccentric.cross && full.plus === capture().plus
      && position === range.value && all("[data-effect]").every(pressed);
    if (!state.fallback) {
      const stage = value => {
        range.value = value;
        range.dispatchEvent(new Event("input"));
        return find(".player-label").textContent;
      };
      const select = (where, source) => {
        const before = range.value;
        find(where + ' [data-source="' + source + '"]').click();
        const selected = all('[data-source][aria-pressed="true"]');
        if (selected.length !== 2 || selected.some(b => b.dataset.source !== source)
            || before !== range.value || !button.classList.contains("paused")) throw Error("Source switch lost sync");
      };
      const tide = () => binaryModel.orbit(9.3);
      const bns = tide();
      hero("tides").click();
      if (pressed(research("tides")) || bns.tide <= 0 || tide().tide !== 0 || tide().plus === bns.plus)
        throw Error("Tidal response missing");
      find('[data-topic="3"]').click();
      select(".inspiral","bbh");
      if (!hero("tides").hidden || !research("tides").hidden || tide().tide !== 0
          || !find(".diagram-title").textContent.includes("Ringdown")) throw Error("Expected a vacuum binary");
      const hole = stage(800);
      select(".study","nsbh");
      if (hero("tides").hidden || pressed(hero("tides"))) throw Error("Lost tidal preference");
      const plunge = stage(690);
      const direct = binaryModel.envelope(10);
      research("tides").click();
      const disruption = stage(660);
      const disk = stage(800);
      if (!pressed(hero("tides")) || binaryModel.envelope(10) >= direct || tide().tide <= 0)
        throw Error("Expected disruption cutoff");
      select(".inspiral","bns");
      state.sources = [hole,plunge,disruption,disk,find(".player-label").textContent];
      stage(position);
      state.webgl = find(".binary").getContext("webgl2").getError();
    }
    for (const lang of ["zh", "en"]) {
      find('[data-lang-switch="' + lang + '"]').click();
      const visible = all("nav a:first-child [data-lang]").filter(node => getComputedStyle(node).display !== "none");
      state.languages.push(visible.map(node => node.textContent).join(""));
      state.overflow ||= document.documentElement.scrollWidth > innerWidth;
    }
    for (const tab of all("[data-topic]")) {
      tab.click();
      if (all(".topic p:not([hidden])").length !== 1) throw Error("Expected one active research topic");
      state.topics.push(find("#diagram").getAttribute("aria-label"));
    }
    find("[data-topic]").click();
    find(initialLanguage === "en" ? "[data-lang-switch=en]" : "[data-lang-switch=zh]").click();
    return state;
  });

  assert.equal(report.mobile, mobile);
  assert.ok(report.effects);
  assert.equal(report.fallback, fallback);
  assert.ok(report.portrait && report.diagram && !report.overflow);
  assert.equal(report.papers, 3);
  assert.ok(report.links);
  assert.deepEqual(report.languages, ["研究方向", "Research"]);
  assert.equal(new Set(report.topics).size, 4);
  if (mobile) assert.ok(report.menu);
  if (!fallback) {
    assert.equal(report.paused, !motion);
    assert.equal(report.webgl, 0);
    [/Ringdown/,/Direct plunge/,/Tidal disruption/,/Disk/,/Oscillating remnant/]
      .forEach((pattern,i) => assert.match(report.sources[i],pattern));
    assert.match(report.stages[0], /Inspiral/);
    assert.match(report.stages[1], /Merger/);
    assert.match(report.stages[2], /Post-merger/);
    assert.equal(report.stages[3], report.stages[0]);
    assert.ok(report.scrubbed && report.chirp && report.resumed && report.visibleBinary);
  }
  return report;
}

async function checkArchive(page) {
  const report = await page.evaluate(() => ({
    count: document.querySelectorAll(".paper").length,
    expected: publications.length,
    overflow: document.documentElement.scrollWidth > innerWidth
  }));
  assert.ok(report.count > 0 && report.count === report.expected && !report.overflow);
  return report;
}

module.exports = { checkHome, checkArchive };

async function run() {
  const { chromium } = require("playwright");
  const browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch());
  try {
    for (const [width, height, motion, fallback] of [
      [1440, 900, true, false], [390, 844, false, false], [1280, 720, false, true]
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        reducedMotion: motion ? "no-preference" : "reduce"
      });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("https://api.visitorbadge.io/**", route => route.abort());
      if (fallback) await page.route("**/three.min.js", route => route.abort());
      await page.goto(file("index.html"));
      console.log(width, await checkHome(page, { mobile: width <= 720, motion, fallback }));
      await page.goto(file("publications.html"));
      console.log("Archive", await checkArchive(page));
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

if (require.main === module) run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
