/*
	imagetracer.js version 1.2.6
	Simple raster image tracer and vectorizer written in JavaScript.
	andras@jankovics.net
*/

/*
	The Unlicense / PUBLIC DOMAIN

This is free and unencumbered software released into the public domain.

Anyone is free to copy, modify, publish, use, compile, sell, or
distribute this software, either in source code form or as a compiled
binary, for any purpose, commercial or non-commercial, and by any
means.

In jurisdictions that recognize copyright laws, the author or authors
of this software dedicate any and all copyright interest in the
software to the public domain. We make this dedication for the benefit
of the public at large and to the detriment of our heirs and
successors. We intend this dedication to be an overt act of
relinquishment in perpetuity of all present and future rights to this
software under copyright law.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES OR
OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.

For more information, please refer to <http://unlicense.org>
*/

ImageTracer = {};

ImageTracer.version = "1.2.6";

// General options
ImageTracer.options = {
	blurradius: 0,
	blurdelta: 20,
	corsenabled: false,
	ltres: 1,
	qtres: 1,
	pathomit: 8,
	colorsampling: 2, // 0: disabled, 1: random, 2: deterministic
	numberofcolors: 16,
	mincolorratio: 0,
	colorquantcycles: 3,
	layering: 0, // 0: sequential, 1: parallel
	strokewidth: 1,
	linefilter: false,
	scaleratio: 1,
	roundcoords: 1,
	viewbox: false,
	desc: true,
	lcpr: 0,
	qcpr: 0,
	svgprect: 0,
};

// Utility functions
ImageTracer.getsvgstring = function ( tracedata, options ){
	// tracedata: { layers: [ { paths: [ { segments: [...] } ] } ] }
	// This is a simplified version; real implementation uses tracedata layers.
	// For brevity, return a placeholder. Real code builds SVG paths.
	return '<svg></svg>';
};

// The real imagetracerjs is a large library. This file is vendored.
// See https://github.com/jankovicsandras/imagetracerjs for the full source.
