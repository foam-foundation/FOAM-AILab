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

// A line where a definition starts, such as foam.CLASS({ ... }) or a helper
// that defines a class, such as foam.RULE_PREDICATE({ ... }): the files are cut
// there, and each piece is matched to the spec FOAM loaded from it.
const DEFINITION = /^(?=[ \t]*foam\.[A-Z][A-Z0-9_]*\s*\()/m;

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
 *     payload: "foam.CLASS({\n  package: 'foam.core.ai.dataset',\n  name: 'AlpacaSample', ..." }
 *
 * The spec decides which models are kept; the payload is the model's own text,
 * taken from its file as it was written, comments included. A spec with no
 * text of its own, such as a class FOAM generates from an interface, gives
 * null.
 */
function chunkOf_(type, spec) {
  // A relationship's id is its source model plus its forwardName, such as
  // foam/core/auth/User/relationships/grants.js: a model can have many
  // relationships, but only one per forwardName.
  const id = type === 'RELATIONSHIP' ?
    path.join(...spec.sourceModel.split('.'), 'relationships', spec.forwardName + '.js') :
    path.join(...(spec.package || '').split('.'), spec.name + '.js');

  const text = textOf_(type, spec);
  return text && { id, payload: text + '\n' };
}

const definitions_ = {};

/**
 * The definitions written in a file, read once per file: from each line where
 * a definition starts to the parenthesis that closes its call, so a comment or
 * a string that mentions foam.CLASS( doesn't cut it short.
 */
function definitionsIn_(file) {
  if ( ! definitions_[file] ) {
    const text  = fs.readFileSync(file, 'utf8');
    const found = [];
    const start = new RegExp(DEFINITION.source, 'gm');
    let m;
    while ( ( m = start.exec(text) ) ) {
      const from = text.indexOf('foam.', m.index);
      const to   = closingParen_(text, text.indexOf('(', from));
      if ( to > 0 ) found.push(text.slice(from, to + 1) + ( text[to + 1] === ';' ? ';' : '' ));
      start.lastIndex = Math.max(start.lastIndex + 1, m.index + 1);
    }
    definitions_[file] = found;
  }
  return definitions_[file];
}

/**
 * The index of the parenthesis that closes the one at open, skipping strings,
 * template strings, comments and regular expressions; -1 if there is none.
 */
function closingParen_(text, open) {
  let depth = 0;
  for ( let i = open ; i < text.length ; i++ ) {
    const c = text[i];
    if ( c === '/' && text[i + 1] === '/' ) { i = text.indexOf('\n', i); if ( i < 0 ) return -1; continue; }
    if ( c === '/' && text[i + 1] === '*' ) { i = text.indexOf('*/', i + 2) + 1; if ( i <= 0 ) return -1; continue; }
    if ( c === '"' || c === "'" || c === '`' ) {
      for ( i++ ; i < text.length && text[i] !== c ; i++ ) if ( text[i] === '\\' ) i++;
      continue;
    }
    // A regular expression, such as /['"]/, where a / follows an operator, a bracket, => or return
    if ( c === '/' && /(?:[(,=:[!&|?{};>]|\breturn)\s*$/.test(text.slice(Math.max(0, i - 20), i)) ) {
      let inClass = false;
      for ( i++ ; i < text.length && text[i] !== '\n' ; i++ ) {
        if ( text[i] === '\\' ) { i++; continue; }
        if ( text[i] === '[' ) inClass = true;
        else if ( text[i] === ']' ) inClass = false;
        else if ( text[i] === '/' && ! inClass ) break;
      }
      continue;
    }
    if ( c === '(' ) depth++;
    if ( c === ')' && --depth === 0 ) return i;
  }
  return -1;
}

/**
 * The text of one spec in its file: the definition whose first name is the
 * spec's, or for a relationship, whose models and forwardName are. An enum,
 * an interface or a relationship is written with its own call; a class can
 * also come from a helper, such as foam.RULE_PREDICATE.
 */
function textOf_(type, spec) {
  const quoted = value => new RegExp('[\'"]' + String(value).replace(/[.$]/g, '\\$&') + '[\'"]');
  return definitionsIn_(spec.source).find(text => {
    if ( type !== 'CLASS' && ! text.startsWith('foam.' + type + '(') ) return false;
    if ( type === 'RELATIONSHIP' ) {
      return quoted(spec.sourceModel).test(text) && quoted(spec.targetModel).test(text) &&
        ( ! /forwardName\s*:/.test(text) || quoted(spec.forwardName).test(text) );
    }
    const name = text.match(/\bname\s*:\s*['"]([^'"]+)['"]/);
    return name && name[1] === spec.name;
  }) || null;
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

    // The whole model is one chunk, its text as written; a model FOAM generated
    // has no text of its own, and a model over max characters is left out.
    const chunk = chunkOf_(type, spec);
    if ( ! chunk ) {
      skipped['generated'] = (skipped['generated'] || 0) + 1;
      continue;
    }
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
