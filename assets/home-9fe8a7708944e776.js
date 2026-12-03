// The lab's fixed-substep damped spring, with one paint per active surface.
// Pointer accent, compression, magnetic motion and nav reversal share this clock.
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const moving = new Set();
const paints = new Set();
let frameId = 0;
let previousTime = 0;

function paintAll() {
  for (const paint of paints) paint();
  paints.clear();
}

function tick(time) {
  const elapsed = previousTime ? (time - previousTime) / 1000 : 1 / 60;
  previousTime = time;
  for (const spring of moving)
    spring.step(Math.max(0.001, Math.min(0.08, elapsed)));
  paintAll();
  frameId = moving.size ? requestAnimationFrame(tick) : 0;
  if (!frameId) previousTime = 0;
}

class Spring {
  constructor(value, stiffness, damping, paint) {
    this.value = this.target = value;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
    this.paint = paint;
  }
  to(target, immediate = false) {
    this.target = target;
    if (immediate || motionPreference.matches || document.hidden) {
      this.finish();
      this.paint();
      return;
    }
    if (this.value === target && this.velocity === 0) return;
    moving.add(this);
    if (!frameId) frameId = requestAnimationFrame(tick);
  }
  finish() {
    this.value = this.target;
    this.velocity = 0;
    moving.delete(this);
  }
  step(remaining) {
    while (remaining > 0.000001) {
      const dt = Math.min(1 / 120, remaining);
      this.velocity +=
        ((this.target - this.value) * this.stiffness -
          this.velocity * this.damping) *
        dt;
      this.value += this.velocity * dt;
      remaining -= dt;
    }
    if (
      Math.abs(this.velocity) < 0.02 &&
      Math.abs(this.target - this.value) < 0.0008
    )
      this.finish();
    paints.add(this.paint);
  }
}

function settle() {
  cancelAnimationFrame(frameId);
  frameId = previousTime = 0;
  for (const spring of moving) {
    spring.finish();
    paints.add(spring.paint);
  }
  paintAll();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) settle();
});
window.addEventListener("pagehide", settle);
motionPreference.addEventListener("change", settle);

function enableLens(layer) {
  // One precomputed output of the pinned Liquid Glass v1.0.0 renderLensMap.
  // Its transparent curved rim bends a copy of the rail's reflected streak.
  if (
    navigator.connection?.saveData ||
    matchMedia("(any-pointer: coarse) and (max-width: 48rem)").matches ||
    matchMedia("(forced-colors: active)").matches ||
    !window.SVGFEDisplacementMapElement
  )
    return;
  const ns = "http://www.w3.org/2000/svg";
  function make(name, attributes) {
    const element = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attributes))
      element.setAttribute(key, value);
    return element;
  }
  const svg = make("svg", { class: "prism-filters", "aria-hidden": "true" });
  const filter = make("filter", {
    id: "prism-refraction",
    x: "0%",
    y: "0%",
    width: "100%",
    height: "100%",
    "color-interpolation-filters": "sRGB",
  });
  const map = make("feImage", {
    href: "/assets/lens-ab92d3ebf2ebcb5a.png",
    width: "100%",
    height: "100%",
    preserveAspectRatio: "none",
    result: "map",
  });
  filter.append(
    map,
    make("feDisplacementMap", {
      in: "SourceGraphic",
      in2: "map",
      scale: "11",
      xChannelSelector: "R",
      yChannelSelector: "G",
    }),
  );
  svg.append(filter);
  document.body.append(svg);
  layer.style.filter = "url(#prism-refraction)";
}

function mountNavigation(nav) {
  if (!nav) return;
  const links = [...nav.querySelectorAll("li a")];
  if (!links.length) return;
  const capsule = document.createElement("span");
  const reflection = document.createElement("span");
  capsule.className = "prism-capsule";
  capsule.setAttribute("aria-hidden", "true");
  reflection.className = "prism-reflection";
  capsule.append(reflection);
  nav.prepend(capsule);
  enableLens(reflection);

  const sections = links.map((link) =>
    document.getElementById(link.hash.slice(1)),
  );
  let boxes = [];
  let thresholds = [];
  let selected = sections.every(Boolean)
    ? 0
    : location.pathname.startsWith("/notes/")
      ? 1
      : 0;
  let hovered = -1;
  let focused = -1;
  let target = selected;
  const x = new Spring(0, 400, 33, render);
  const width = new Spring(0, 390, 33, render);
  function render() {
    const box = boxes[target];
    if (!box) return;
    const stretch = Math.min(13, Math.abs(x.velocity) * 0.018);
    const left = x.value - stretch / 2;
    const height = box.height - stretch * 0.12;
    const top = box.top + (box.height - height) / 2;
    capsule.style.width = (width.value + stretch).toFixed(3) + "px";
    capsule.style.height = height.toFixed(3) + "px";
    capsule.style.transform =
      "translate3d(" + left.toFixed(3) + "px," + top.toFixed(3) + "px,0)";
    reflection.style.setProperty("--rail-x", -left + "px");
    reflection.style.setProperty("--rail-y", -top + "px");
  }
  function aim(immediate) {
    target = hovered >= 0 ? hovered : focused >= 0 ? focused : selected;
    if (!boxes[target]) return;
    x.to(boxes[target].left, immediate);
    width.to(boxes[target].width, immediate);
  }
  function readScroll() {
    if (!sections.every(Boolean)) return;
    const line = scrollY + Math.min(innerHeight * 0.34, 205);
    let index = 0;
    for (let i = 1; i < thresholds.length; i++)
      if (thresholds[i] <= line) index = i;
    if (
      scrollY > 0 &&
      scrollY + innerHeight >= document.documentElement.scrollHeight - 2
    )
      index = links.length - 1;
    if (selected !== index) {
      selected = index;
      setCurrent();
      aim(false);
    }
  }
  function setCurrent() {
    links.forEach((link, i) => {
      if (i === selected) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  function measureNav() {
    const origin = nav.getBoundingClientRect();
    const left = origin.left + nav.clientLeft;
    const top = origin.top + nav.clientTop;
    boxes = links.map((link) => {
      const box = link.getBoundingClientRect();
      return {
        left: box.left - left,
        top: box.top - top,
        width: box.width,
        height: box.height,
      };
    });
    reflection.style.setProperty("--rail-width", nav.clientWidth + "px");
    reflection.style.setProperty("--rail-height", nav.clientHeight + "px");
    aim(true);
  }
  function measureSections() {
    if (!sections.every(Boolean)) return;
    thresholds = sections.map(
      (section) => section.getBoundingClientRect().top + scrollY,
    );
    readScroll();
  }
  function refreshLayout() {
    measureSections();
    measureNav();
  }
  for (const [i, link] of links.entries()) {
    link.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "touch") {
        hovered = i;
        aim(false);
      }
    });
    link.addEventListener("focus", () => {
      focused = link.matches(":focus-visible") ? i : -1;
      aim(false);
    });
    link.addEventListener("blur", () => {
      focused = -1;
      aim(false);
    });
    link.addEventListener("click", () => {
      focused = -1;
      hovered = -1;
    });
  }
  nav.addEventListener("pointerleave", () => {
    hovered = -1;
    aim(false);
  });
  window.addEventListener("hashchange", readScroll);
  window.addEventListener("scroll", readScroll, { passive: true });
  window.addEventListener("pageshow", refreshLayout);
  window.addEventListener("resize", refreshLayout, { passive: true });
  if (window.ResizeObserver) {
    new ResizeObserver(measureNav).observe(nav);
    if (sections.every(Boolean)) {
      const observer = new ResizeObserver(measureSections);
      for (const node of [...sections, document.querySelector("main")])
        observer.observe(node);
    }
  }
  document.fonts?.ready.then(refreshLayout);
  setCurrent();
  refreshLayout();
}

// Blink also supports SVG displacement on the live backdrop. Limit this
// extra pass to a hovered/focused action. The native text remains outside it.
const liveBackdrop =
  !!window.chrome && CSS.supports("backdrop-filter", "url(#prism-refraction)");
function mountControl(host) {
  const title = host.classList.contains("contact-title");
  const bend =
    liveBackdrop &&
    document.getElementById("prism-refraction") &&
    host.matches(
      ".read,.glass-action,.artifact-action a,.line-action a,.article-actions a,.social a,.contact button",
    );
  function light(active) {
    if (bend)
      host.style.backdropFilter = active ? "url(#prism-refraction)" : "";
  }
  const hover = new Spring(0, 300, 26, render);
  const press = new Spring(0, 560, 25, render);
  const mx = new Spring(0, 180, title ? 24 : 21, render);
  const my = new Spring(0, 180, title ? 24 : 21, render);
  let rect = null;
  let scrollAtEntry = 0;
  function render() {
    const scale =
      1 +
      hover.value * (title ? 0.008 : 0.027) -
      press.value * (title ? 0.024 : 0.067);
    const stretch = Math.min(
      title ? 0.008 : 0.015,
      Math.abs(mx.velocity) * 0.0005,
    );
    host.style.transform = motionPreference.matches
      ? ""
      : "translate3d(" +
        (mx.value * (title ? 8 : 3.4)).toFixed(2) +
        "px," +
        (my.value * (title ? 4 : 2.5) + press.value).toFixed(2) +
        "px,0) scale(" +
        (scale + stretch + press.value * 0.013).toFixed(4) +
        "," +
        (scale - press.value * 0.016).toFixed(4) +
        ")";
    if (title) return;
    host.style.setProperty("--hover", hover.value.toFixed(3));
    host.style.setProperty("--lx", (50 + mx.value * 48).toFixed(1) + "%");
    host.style.setProperty("--ly", (28 + my.value * 48).toFixed(1) + "%");
  }
  function track(event) {
    if (event.pointerType === "touch") return;
    if (!rect || scrollAtEntry !== scrollY) {
      rect = host.getBoundingClientRect();
      scrollAtEntry = scrollY;
    }
    const clamp = (value) => Math.max(-1, Math.min(1, value));
    mx.to(clamp((2 * (event.clientX - rect.left)) / rect.width - 1));
    my.to(clamp((2 * (event.clientY - rect.top)) / rect.height - 1));
  }
  function clear() {
    rect = null;
    const focused = host.matches(":focus-visible");
    light(focused);
    hover.to(focused ? 1 : 0);
    press.to(0);
    mx.to(0);
    my.to(0);
  }
  host.addEventListener("pointerenter", (e) => {
    if (e.pointerType === "touch") return;
    rect = null;
    light(true);
    hover.to(1);
    track(e);
  });
  host.addEventListener("pointermove", track, { passive: true });
  host.addEventListener("pointerleave", clear);
  host.addEventListener("pointerdown", (e) => {
    if (e.button === 0) press.to(1);
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
    host.addEventListener(name, () => press.to(0));
  host.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") press.to(1);
  });
  host.addEventListener("keyup", () => press.to(0));
  host.addEventListener("focus", () => {
    light(true);
    hover.to(1);
  });
  host.addEventListener("blur", clear);
  motionPreference.addEventListener("change", render);
}

function mountDisclosure(details) {
  const summary = details.querySelector("summary");
  const clip = details.querySelector(".foldout-clip");
  const body = clip.firstElementChild;
  let height = 0;
  let animating = false;
  const openness = new Spring(Number(details.open), 520, 43, render);

  function render() {
    const fraction = Math.max(0, Math.min(1, openness.value));
    if (openness.value === openness.target && openness.velocity === 0) {
      if (fraction === 0) details.open = false;
      clip.style.blockSize = "";
      clip.inert = false;
      details.style.removeProperty("--openness");
      animating = false;
    } else {
      clip.style.blockSize = (height * fraction).toFixed(2) + "px";
      details.style.setProperty("--openness", fraction.toFixed(3));
    }
  }

  summary.addEventListener("click", (event) => {
    if (event.defaultPrevented || (motionPreference.matches && !animating))
      return;
    event.preventDefault();
    const open = animating ? openness.target === 0 : !details.open;
    if (!animating) {
      const current = Number(details.open);
      openness.to(current, true);
      clip.style.blockSize = current ? "auto" : "0px";
      details.open = true;
      height = body.getBoundingClientRect().height;
    }
    animating = true;
    clip.inert = true;
    openness.to(Number(open));
  });

  if (window.ResizeObserver) {
    new ResizeObserver(([entry]) => {
      const next = entry.borderBoxSize?.[0]?.blockSize;
      if (!animating || !next || next === height) return;
      // Keep the painted height continuous if content wraps during a reversal.
      openness.value *= height / next;
      openness.velocity *= height / next;
      height = next;
    }).observe(body);
  }
}

function mountHeroLighting(instrument) {
  if (!instrument || !matchMedia("(any-pointer: fine)").matches) return;
  const x = new Spring(0, 170, 24, render);
  const y = new Spring(0, 170, 24, render);
  function render() {
    instrument.style.setProperty("--signal-x", x.value.toFixed(2) + "px");
    instrument.style.setProperty("--signal-y", y.value.toFixed(2) + "px");
  }
  let bounds;
  instrument.addEventListener("pointerenter", () => {
    bounds = instrument.getBoundingClientRect();
  });
  instrument.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse" || motionPreference.matches || !bounds)
        return;
      x.to(12 * ((event.clientX - bounds.left) / bounds.width - 0.5));
      y.to(9 * ((event.clientY - bounds.top) / bounds.height - 0.5));
    },
    { passive: true },
  );
  function reset() {
    x.to(0);
    y.to(0);
  }
  instrument.addEventListener("pointerleave", reset);
  motionPreference.addEventListener("change", reset);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) reset();
  });
}

function mountCursor() {
  const cursor = document.createElement("span");
  cursor.className = "prism-cursor";
  cursor.setAttribute("aria-hidden", "true");
  const light = document.createElement("span");
  light.className = "prism-light";
  light.setAttribute("aria-hidden", "true");
  light.append(document.createElement("i"));
  let surface, bounds;
  let live = false;
  const x = new Spring(0, 520, 43, render);
  const y = new Spring(0, 520, 43, render);
  function render() {
    cursor.style.transform =
      "translate3d(" +
      x.value.toFixed(2) +
      "px," +
      y.value.toFixed(2) +
      "px,0)";
    if (bounds) {
      light.firstElementChild.style.translate =
        (x.value - bounds.left).toFixed(1) +
        "px " +
        (y.value - bounds.top).toFixed(1) +
        "px";
    }
  }
  function extinguish() {
    light.classList.remove("lit");
    surface = bounds = null;
  }
  function hide() {
    extinguish();
    live = false;
    cursor.classList.remove("visible");
    x.finish();
    y.finish();
  }
  addEventListener(
    "pointermove",
    (event) => {
      if (
        event.pointerType !== "mouse" ||
        motionPreference.matches ||
        document.hidden
      ) {
        if (live) hide();
        return;
      }
      const next = event.target.closest?.(
        ".project-entry,.contact-section,.instrument-readout,.results > div,.article-contents,.study .diagram,.study .verification,.study .claim-list li",
      );
      if (next !== surface) {
        if (next) {
          surface = next;
          bounds = next.getBoundingClientRect();
          next.append(light);
          render();
          light.classList.add("lit");
        } else if (surface) {
          extinguish();
        }
      }
      if (!cursor.isConnected) document.body.append(cursor);
      cursor.classList.toggle(
        "over",
        !!event.target.closest?.("button,a,summary"),
      );
      x.to(event.clientX, !live);
      y.to(event.clientY, !live);
      if (!live) cursor.classList.add("visible");
      live = true;
    },
    { passive: true },
  );
  document.addEventListener("pointerout", (e) => {
    if (!e.relatedTarget) hide();
  });
  addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") hide();
  });
  addEventListener("scroll", extinguish, { passive: true });
  addEventListener("resize", extinguish, { passive: true });
  addEventListener("blur", hide);
  addEventListener("pagehide", hide);
  motionPreference.addEventListener("change", hide);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hide();
  });
}

function mountContact(root) {
  const link = root?.querySelector(".email a");
  if (!link) return;
  const address = link.textContent.trim();
  const compose =
    "https://mail.google.com/mail/?view=cm&fs=1&to=" +
    encodeURIComponent(address);
  if (link.href !== compose) return;
  // A package-scoped SENDTO attempt on Chrome for Android, with web compose
  // owned by Chrome's intent fallback. Desktop and modified clicks use href.
  if (
    /Android/i.test(navigator.userAgent) &&
    /Chrome\//.test(navigator.userAgent) &&
    !/; wv[) ]/.test(navigator.userAgent)
  ) {
    const intent =
      "intent:" +
      encodeURIComponent(address) +
      "#Intent;scheme=mailto;action=android.intent.action.SENDTO;package=com.google.android.gm;S.browser_fallback_url=" +
      encodeURIComponent(compose) +
      ";end";
    for (const action of [link, root.querySelector(".contact-title")]) {
      action?.addEventListener("click", (event) => {
        if (
          event.defaultPrevented ||
          !event.isTrusted ||
          event.button !== 0 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return;
        event.preventDefault();
        location.assign(intent);
      });
    }
  }

  if (!window.isSecureContext || !navigator.clipboard?.writeText) return;
  const button = document.createElement("button");
  const status = document.createElement("span");
  button.type = "button";
  button.textContent = "Copy email";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  let request = 0;
  button.addEventListener("click", async () => {
    const current = ++request;
    status.textContent = "";
    let message;
    try {
      await navigator.clipboard.writeText(address);
      message = "Email address copied.";
    } catch {
      message = "Copy unavailable. Select the email address to copy it.";
    }
    if (current === request) status.textContent = message;
  });
  link.parentNode.after(button, status);
}

function mountArticleContents(nav) {
  if (!nav) return;
  const links = nav.querySelectorAll('a[href^="#"]');
  function markLocation() {
    for (const link of links) {
      if (link.hash === location.hash) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }
  addEventListener("hashchange", markLocation);
  addEventListener("pageshow", markLocation);
  markLocation();
}

mountArticleContents(document.querySelector(".article-contents"));
mountContact(document.querySelector("#contact"));
for (const details of document.querySelectorAll(".foldout"))
  mountDisclosure(details);
mountNavigation(document.querySelector(".masthead nav"));
for (const host of document.querySelectorAll(
  ".read,.glass-action,.artifact-action a,.line-action a,.article-actions a,.social a,.contact button,.contact-title,.foldout summary,.article-contents a",
))
  mountControl(host);
mountHeroLighting(document.querySelector(".instrument"));
mountCursor();
