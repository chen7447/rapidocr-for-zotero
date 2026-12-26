"use strict";

var chromeHandle;
var resProto;
var addonContext;

function install(_data, _reason) {}

/**
 * Global scope for the plugin bundle.
 *
 * Zotero 11 (Firefox 153) freezes the built-ins of the bootstrap scope. The
 * bundled pdf.js ships core-js polyfills that extend built-in prototypes, and
 * pdf-lib assigns inherited members such as `Foo.prototype.toString = ...`;
 * both throw on frozen built-ins. So the bundle gets a sandbox of its own with
 * freezing off. Older versions ignore the option.
 *
 * The globals mirror what Zotero puts into a plugin's bootstrap scope.
 */
function createAddonSandbox(id) {
  const sandbox = new Components.utils.Sandbox(
    Services.scriptSecurityManager.getSystemPrincipal(),
    {
      sandboxName: `${id} bundle`,
      freezeBuiltins: false,
      wantGlobalProperties: [
        "atob", "btoa", "Blob", "crypto", "CSS", "ChromeUtils", "DOMParser",
        "fetch", "File", "FileReader", "TextDecoder", "TextEncoder", "URL",
        "URLSearchParams", "XMLHttpRequest",
      ],
    },
  );
  Object.assign(sandbox, {
    Zotero,
    Services,
    IOUtils,
    PathUtils,
    Worker,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  });
  return sandbox;
}

async function startup({ id, version, rootURI }, _reason) {
  await Zotero.initializationPromise;

  const addonManagerStartup = Components.classes[
    "@mozilla.org/addons/addon-manager-startup;1"
  ].getService(Components.interfaces.amIAddonManagerStartup);
  chromeHandle = addonManagerStartup.registerChrome(
    Services.io.newURI(rootURI + "manifest.json"),
    [
      ["content", "pdfocrforzotero", rootURI + "content/"],
      ["locale", "pdfocrforzotero", "en-US", rootURI + "locale/en-US/"],
      ["locale", "pdfocrforzotero", "zh-CN", rootURI + "locale/zh-CN/"],
    ],
  );

  // Register resource://pdfocrforzotero/ → rootURI (jar: URL) so the OCR
  // Web Worker can be loaded via `new Worker("resource://...")` — Firefox
  // does not support `new Worker("jar:...")` but does support resource://.
  resProto = Services.io
    .getProtocolHandler("resource")
    .QueryInterface(Components.interfaces.nsIResProtocolHandler);
  resProto.setSubstitution("pdfocrforzotero", Services.io.newURI(rootURI));

  addonContext = createAddonSandbox(id);
  Object.assign(addonContext, { addonID: id, addonVersion: version, addonRoot: rootURI });
  addonContext._globalThis = addonContext;
  // The bundled onnxruntime-web glue calls console.* at factory init; the
  // bootstrap sandbox doesn't expose `console` as a bare global.
  addonContext.console = {
    log: (...args) => Zotero.debug(`[ORT] ${args.map(String).join(" ")}`),
    warn: (...args) => Zotero.debug(`[ORT][warn] ${args.map(String).join(" ")}`),
    error: (...args) => Zotero.debug(`[ORT][error] ${args.map(String).join(" ")}`),
  };
  // onnxruntime-web also calls performance.now() / performance.timeOrigin
  // for profiling; the bootstrap sandbox lacks these globals.
  addonContext.performance = {
    now: () => Date.now(),
    timeOrigin: Date.now(),
  };

  // Zotero 11 (Firefox 153) refuses jar:file: scripts unless allowUnsafeURL is
  // set; older versions ignore the option.
  Services.scriptloader.loadSubScriptWithOptions(
    rootURI + "content/scripts/pdf-ocr-for-zotero.js",
    { target: addonContext, allowUnsafeURL: true },
  );
  await Zotero.PDFOCRForZotero.hooks.onStartup();
}

async function onMainWindowLoad({ window }, _reason) {
  await Zotero.PDFOCRForZotero?.hooks.onMainWindowLoad(window);
}

async function onMainWindowUnload({ window }, _reason) {
  await Zotero.PDFOCRForZotero?.hooks.onMainWindowUnload(window);
}

async function shutdown(_data, reason) {
  if (reason !== APP_SHUTDOWN) {
    await Zotero.PDFOCRForZotero?.hooks.onShutdown();
  }

  Zotero.PDFOCRForZotero = undefined;
  addonContext = undefined;

  if (resProto) {
    resProto.setSubstitution("pdfocrforzotero", null);
    resProto = undefined;
  }

  if (chromeHandle) {
    chromeHandle.destruct();
    chromeHandle = undefined;
  }
}

function uninstall(_data, _reason) {}
