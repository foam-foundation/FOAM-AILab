#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// Cuts FOAM models into chunks for the dataset generator, reusing FOAM's
// built-in model loader instead of parsing the model files itself.
//
// Each type of FOAM model declaration has a built-in function: foam.CLASS,
// foam.ENUM, foam.INTERFACE and foam.RELATIONSHIP. The function takes the
// declaration's spec and registers it as a model of that type. Every spec
// also records the file it came from, in spec.source.
//
// As each spec gets loaded, it is registered in foam.UNUSED, with the
// exception of relationships, by the model's id, which is its package and
// name, such as foam.core.ai.dataset.AlpacaSample. Along with it, FOAM
// registers a factory: a function that creates the class from the spec the
// first time the class is needed. Once the class is created, the spec moves
// to foam.USED. A relationship, however, is created right away, and its spec
// is added to the list foam.__RELATIONSHIPS__.
//
// This script reuses these loaded specs to create meaningful chunks: each
// model that fits in --max characters is one chunk, whole, so it shows how
// its members work together; a bigger model is left out. Each relationship
// is a chunk. Tests are models too, loaded with the test flag, and are kept.
//
// Besides sizing, the script filters out FOAM's internals, which would only
// confuse a model that is learning how to use FOAM: refinements, FOAM's own
// packages (foam.lang, foam.parse, ...), and models that extend foam.lang
// classes.
//
// Usage:
//
//   node tools/chunk.js foam3/src/foam/core/ai/dataset            prints the chunks
//   node tools/chunk.js foam3/src/foam/core/ai/dataset --write    writes them to build/chunks/
//
// To step through it, debug it as you would any Node script.
//
// Names: CONSTANTS are defined at the top of the file, functions_ in this
// file, and foam, fs and path outside it. Any other lowercase name is a
// parameter or local variable of the function it's in.


// Node's built-in modules: fs to write the chunk files, path to build file paths.
const fs   = require('node:fs');
const path = require('node:path');

// The app's folder, one up from tools/.
const ROOT = path.resolve(__dirname, '..');

// Where --write puts the chunks, one file each.
const OUT  = path.join(ROOT, 'build/chunks');

// Keys foam.CLASS adds to a spec when it registers it: the model's id, the
// file it came from, the order it was loaded in, and the build flags it was
// loaded under. They aren't in the model file, so the chunks leave them out.
const OMITTED_KEYS = [ 'id', 'source', 'order', 'flags' ];

// Maps a spec's class to the declaration type we use; CLASS is the default.
const DECLARATION_TYPES = {
  'foam.lang.EnumModel':      'ENUM',
  'foam.lang.InterfaceModel': 'INTERFACE'
};

// A model's keys that hold what it does. A class with none of them, only a
// header and documentation, such as a JS companion of a Java class, has
// nothing to teach.
const CONTENT_KEYS = [
  'properties', 'methods', 'actions', 'listeners', 'constants', 'topics', 'axioms', 'css', 'javaCode', 'grammars'
];

// FOAM internals.
const SKIPPED_PACKAGES = [
  'foam.lang', 'foam.java', 'foam.parse', 'foam.lib.parse', 'foam.lib.json', 'foam.box', 'foam.mlang', 'foam.core.boot'
];

/**
 * Loads foam3 with foam_node.js, then the app's pom.js, and outputs every
 * model and relationship in the app's build as { type, spec }, sorted by
 * file and then in the order they were loaded.
 */
function loadModels_() {
  // Suppress FOAM's warnings while loading; they're not relevant for our purpose.
  const log = console.log, warn = console.warn;
  console.log = console.warn = () => {};
  try {
    // Sets FOAM up for Node: creates the global foam, with foam.POM and a
    // foam.require that executes the files a POM lists. Nothing else in this
    // script works without it.
    require(path.join(ROOT, 'foam3/src/foam_node.js'));

    // Tests load only under the test flag, as in a test build; set it before
    // the POM, as setFlags would.
    foam.flags.test    = true;
    foam.setFlags.test = true;

    // Loads the app's POM, as a build does. It lists foam3's POM first, whose
    // first files define foam.CLASS and the other declaration functions, then
    // every model file of foam3 and the app. Each file is executed, so each
    // declaration registers its spec. The app's setFlags, such as ml, decide
    // which files are in, as in the build.
    require(path.join(ROOT, 'pom.js'));
  } finally {
    console.log  = log;
    console.warn = warn;
  }

  // Registered classes, enums and interfaces.
  const models = [];
  for ( const spec of Object.values({ ...foam.UNUSED, ...foam.USED }) ) {
    models.push({ type: DECLARATION_TYPES[spec.class] || 'CLASS', spec });
  }
  // Register relationships.
  for ( const spec of foam.__RELATIONSHIPS__ || [] ) {
    models.push({ type: 'RELATIONSHIP', spec });
  }
  // Sort by file, then in load order, so a file's models stay together as written.
  return models.sort((a, b) => a.spec.source.localeCompare(b.spec.source) || a.spec.order - b.spec.order);
}

/**
 * Why a model gives no chunk, or null when it does.
 */
function skipReason_(type, spec) {
  if ( type === 'RELATIONSHIP' ) return null;

  if ( spec.refines ) return 'FOAM refinement';
  if ( spec.extends && spec.extends.startsWith('foam.lang.') ) return 'FOAM extension';

  const pkg = spec.package || '';
  for ( const p of SKIPPED_PACKAGES ) {
    if ( pkg === p || pkg.startsWith(p + '.') ) return 'FOAM internal';
  }
  if ( type === 'CLASS' && ! CONTENT_KEYS.some(k => spec[k] && spec[k].length) ) return 'no members';
  return null;
}

/**
 * A model or relationship as one chunk, { id, payload }, for example:
 *   { id: 'foam/core/ai/dataset/AlpacaSample.js',
 *     payload: "foam.CLASS({ package: 'foam.core.ai.dataset', name: 'AlpacaSample', ... });\n" }
 *
 * A spec's keys for models are properties of foam.lang.Model, such as
 * package, name, extends, properties, methods and documentation. A
 * relationship's are properties of foam.dao.Relationship, such as
 * sourceModel, targetModel, forwardName and cardinality. payload_ leaves out
 * the keys FOAM adds when it registers a spec.
 */
function chunkOf_(type, spec) {
  // A relationship's id is its source model plus its forwardName, such as
  // foam/core/auth/User/relationships/grants.js: a model can have many
  // relationships, but only one per forwardName.
  if ( type === 'RELATIONSHIP' ) {
    const file = path.join(...spec.sourceModel.split('.'), 'relationships', spec.forwardName + '.js');
    return { id: file, payload: payload_(type, spec) };
  }

  const file = path.join(...(spec.package || '').split('.'), spec.name + '.js');
  return { id: file, payload: payload_(type, spec) };
}

/**
 * foam.CLASS, foam.ENUM, foam.INTERFACE or foam.RELATIONSHIP, around a spec printed as source.
 */
function payload_(type, spec) {
  const written = {};
  for ( const [ key, value ] of Object.entries(spec) ) {
    if ( OMITTED_KEYS.includes(key) )              continue;
    if ( key === 'class' && DECLARATION_TYPES[value] ) continue;
    written[key] = value;
  }
  return 'foam.' + type + '(' + print_(written, '') + ');\n';
}

/**
 * Turns a loaded value back into source code, so each chunk reads like the
 * model file a developer wrote and still loads as it is. JSON.stringify
 * wouldn't do: it drops functions and turns FOAM objects and classes into
 * plain data.
 */
function print_(value, indent) {
  if ( typeof value === 'string' ) {
    if ( ! value.includes('\n') ) {
      return "'" + value.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
    }
    return '`' + value.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${') + '`';
  }

  // A class, such as of: foam.core.auth.User; an enum's class is an object, not a function.
  if ( isClass_(value) ) return value.id;

  if ( typeof value === 'function' ) return value.toString();

  if ( Array.isArray(value) ) {
    const items = value.map(v => print_(v, indent + '  '));
    const short = '[ ' + items.join(', ') + ' ]';
    if ( short.length <= 60 && ! short.includes('\n') ) return short;
    return '[\n' + items.map(i => indent + '  ' + i).join(',\n') + '\n' + indent + ']';
  }

  if ( value instanceof RegExp ) return value.toString();

  if ( foam.lang.FObject.isInstance(value) ) {
    if ( foam.lang.AbstractEnum.isInstance(value) ) return value.cls_.id + '.' + value.name;
    const set = {};
    for ( const p of value.cls_.getAxiomsByClass(foam.lang.Property) ) {
      if ( value.hasOwnProperty(p.name) ) set[p.name] = value[p.name];
    }
    return value.cls_.id + '.create(' + ( Object.keys(set).length ? print_(set, indent) : '' ) + ')';
  }

  if ( value && typeof value === 'object' ) {
    const entries = [];
    for ( const [ key, v ] of Object.entries(value) ) {
      if ( v === undefined ) continue;
      entries.push(entry_(key, v, indent + '  '));
    }

    // A small object stays on one line, as a short array does.
    const short = '{ ' + entries.join(', ') + ' }';
    if ( short.length <= 60 && ! short.includes('\n') ) return short;
    return '{\n' + entries.map(e => indent + '  ' + e).join(',\n') + '\n' + indent + '}';
  }

  return String(value);
}

/**
 * Whether a value is a FOAM class: it has a model and a prototype, which an object made from it doesn't.
 */
function isClass_(value) {
  return !! ( value && value.model_ && value.prototype );
}

/**
 * key: value; a method written as code() { ... } is printed as it is.
 */
function entry_(key, value, indent) {
  if ( typeof value === 'function' && ! isClass_(value) ) {
    const text = value.toString();
    if ( text.startsWith(key + '(') || text.startsWith('async ' + key + '(') ) return text;
  }
  const name = /^[A-Za-z_$][\w$]*$/.test(key) ? key : "'" + key + "'";
  return name + ': ' + print_(value, indent);
}

/**
 * Chunks the models in the given folders, then prints the counts of models,
 * chunks and skipped models to stderr. Arguments:
 *   <folder>...  folders to chunk, relative to the app's folder
 *   --write      save each chunk as a file under build/chunks, instead of printing it
 *   --max N      the most characters a model's chunk can have; a bigger model is left out; 4000 if not given
 * For example:
 *   node tools/chunk.js foam3/src/foam/u2 foam3/src/foam/dao --write --max 6000
 */
function main(args) {
  const write   = args.includes('--write');
  const maxAt   = args.indexOf('--max');
  const max     = maxAt >= 0 ? Number(args[maxAt + 1]) : 4000;
  const folders = args.filter((a, i) => ! a.startsWith('--') && args[i - 1] !== '--max');
  if ( ! folders.length ) {
    console.error('usage: node tools/chunk.js <folder>... [--write] [--max 4000]');
    process.exit(1);
  }
  // Resolves the folders to full paths and formats them into the standard shape.
  const dirs = folders.map(f => path.resolve(ROOT, f) + path.sep);

  const skipped = {};
  const chunks  = [];
  let   models  = 0;
  // iterate over all the models loaded by FOAM, skipping those that are tests or FOAM internals, and chunking the rest.
  for ( const { type, spec } of loadModels_() ) {

    // Skips the model unless its file is inside one of the given folders.
    if ( ! dirs.some(d => spec.source.startsWith(d)) ) continue;

    models++;
    // Filters out models that don't qualify for the dataset, grouping them by reason.
    const reason = skipReason_(type, spec);
    if ( reason ) {
      skipped[reason] = (skipped[reason] || 0) + 1;
      continue;
    }

    // The whole model is one chunk; a model over max characters is left out.
    const chunk = chunkOf_(type, spec);
    if ( type !== 'RELATIONSHIP' && chunk.payload.length > max ) {
      skipped['over --max'] = (skipped['over --max'] || 0) + 1;
      continue;
    }
    chunks.push(chunk);
  }

  // Writes each chunk to a file under build/chunks, or prints it to stdout.
  if ( write ) {
    fs.rmSync(OUT, { recursive: true, force: true });
    for ( const c of chunks ) {
      const file = path.join(OUT, c.id);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, c.payload);
    }
  } else {
    for ( const c of chunks ) console.log('===== ' + c.id + ' =====\n' + c.payload);
  }

  // Print out stats
  // The summary goes to stderr, so it stays apart from the chunks printed to stdout.
  console.error(models + ' models, ' + chunks.length + ' chunks' + (write ? ' written to ' + path.relative(ROOT, OUT) : '') + '; skipped:', skipped);
}

main(process.argv.slice(2));
