/* @ts-self-types="./vtracer_wasm.d.ts" */

/**
 * Vectorize encoded image bytes (PNG/JPEG/GIF/BMP). Returns the SVG string.
 * @param {Uint8Array | number[]} data
 * @param {any} options
 * @returns {string}
 */
function vectorize_bytes(data, options) {
    let deferred3_0;
    let deferred3_1;
    try {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.vectorize_bytes(ptr0, len0, options);
        var ptr2 = ret[0];
        var len2 = ret[1];
        if (ret[3]) {
            ptr2 = 0; len2 = 0;
            throw takeFromExternrefTable0(ret[2]);
        }
        deferred3_0 = ptr2;
        deferred3_1 = len2;
        return getStringFromWasm0(ptr2, len2);
    } finally {
        wasm.__wbindgen_free(deferred3_0, deferred3_1, 1);
    }
}


/**
 * Vectorize a raw RGBA8 buffer (`width * height * 4` bytes). Returns the SVG.
 * @param {Uint8Array | number[]} data
 * @param {number} width
 * @param {number} height
 * @param {any} options
 * @returns {string}
 */
function vectorize_rgba(data, width, height, options) {
    let deferred5_0;
    let deferred5_1;
    try {
        const val2 = +width;
        const val3 = +height;
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.vectorize_rgba(ptr0, len0, val2, val3, options);
        var ptr4 = ret[0];
        var len4 = ret[1];
        if (ret[3]) {
            ptr4 = 0; len4 = 0;
            throw takeFromExternrefTable0(ret[2]);
        }
        deferred5_0 = ptr4;
        deferred5_1 = len4;
        return getStringFromWasm0(ptr4, len4);
    } finally {
        wasm.__wbindgen_free(deferred5_0, deferred5_1, 1);
    }
}

function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        "./vtracer_wasm_bg.js": {
            __proto__: null,
        },
    };
    return import0;
}

async function init(url) {
  const bytes = await (await fetch(url)).arrayBuffer();
  const module = new WebAssembly.Module(bytes);
  wasmInstance = new WebAssembly.Instance(module, __wbg_get_imports());
  wasm = wasmInstance.exports;
  wasm.__wbindgen_start();
}

globalThis.VTracerWasm = { init, vectorize_bytes, vectorize_rgba };
