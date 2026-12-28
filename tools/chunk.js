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
// This script reuses these loaded specs to create meaningful chunks. A model
// that fits in --max characters is one chunk; a bigger one gives one chunk
// per property, method, action or listener, shown inside the model's
// package, name and extends, with the javaImports its Java uses. Each
// relationship is a chunk.
//
// Besides sizing, the script filters out models that will have a chunker of
// their own, such as tests, and FOAM's internals, which would only confuse a
// model that is learning how to use FOAM: refinements, FOAM's own packages
// (foam.lang, foam.parse, ...), models that extend foam.lang classes, and
// FOAM machinery members such as installInClass.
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

// A model that fits in --max characters stays whole. A bigger one is split:
// each member of these lists becomes a chunk of its own.
const MEMBER_LISTS = [ 'properties', 'methods', 'actions', 'listeners' ];

// The model's keys that every chunk of a split model repeats, so the member
// is shown inside the model it belongs to: its package, its name, and the
// class it extends. Only these few, so the member stays the subject of the
// chunk.
const HEADER = [ 'package', 'name', 'extends' ];

// Keys foam.CLASS adds to a spec when it registers it: the model's id, the
// file it came from, the order it was loaded in, and the build flags it was
// loaded under. They aren't in the model file, so the chunks leave them out.
const OMITTED_KEYS = [ 'id', 'source', 'order', 'flags' ];

// Maps a spec's class to the declaration type we use; CLASS is the default.
const DECLARATION_TYPES = {
  'foam.lang.EnumModel':      'ENUM',
  'foam.lang.InterfaceModel': 'INTERFACE'
};

// FOAM internals.
const SKIPPED_PACKAGES = [
  'foam.lang', 'foam.java', 'foam.parse', 'foam.lib.parse', 'foam.lib.json', 'foam.box', 'foam.mlang', 'foam.core.boot'
];
const SKIPPED_MEMBERS = [ 'installInClass', 'installInProto', 'buildJavaClass' ];

// The member keys whose function's arguments are property names: FOAM calls
// the function again whenever one of those properties changes.
const REACTIVE_KEYS = [ 'expression', 'isEnabled', 'isAvailable' ];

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
  if ( spec.source.split(path.sep).includes('test') ) return 'test';
  if ( type === 'RELATIONSHIP' ) return null;

  if ( spec.refines ) return 'FOAM refinement';
  if ( spec.extends && spec.extends.startsWith('foam.lang.') ) return 'FOAM extension';
  if ( spec.name.endsWith('Test') ) return 'test';

  const pkg = spec.package || '';
  for ( const p of SKIPPED_PACKAGES ) {
    if ( pkg === p || pkg.startsWith(p + '.') ) return 'FOAM internal';
  }
  return null;
}

/**
 * A model's chunks: the whole model when it fits, otherwise one per member.
 *
 * A spec's keys for models are properties of foam.lang.Model, such as:
 *   package, name, extends             repeated in every member chunk
 *   properties, methods, actions,
 *   listeners                          each member becomes a chunk of its own
 *   javaImports                        kept only where a member's Java uses them
 *   class                              left out for enums and interfaces
 *   id, source, order, flags           left out: foam.CLASS adds them
 *   documentation, etc.                kept when the model stays whole
 *
 * A spec's keys for relationships are properties of foam.dao.Relationship, such as:
 *   sourceModel, forwardName           make the chunk's id
 *   source, order                      left out: foam.RELATIONSHIP adds them
 *   targetModel, inverseName,
 *   cardinality, etc.                  kept as written; a relationship is always one chunk
 *
 * Returns a list of { id, payload }, for example:
 *   { id: 'foam/core/ai/dataset/AlpacaSample/properties/instruction.js',
 *     payload: "foam.CLASS({ package: 'foam.core.ai.dataset', name: 'AlpacaSample', properties: [ ... ] });\n" }
 */
function chunksOf_(type, spec, max) {
  // A relationship is always one chunk. Its id is its source model plus its
  // forwardName, such as foam/core/auth/User/relationships/grants.js: a model
  // can have many relationships, but only one per forwardName.
  if ( type === 'RELATIONSHIP' ) {
    const file = path.join(...spec.sourceModel.split('.'), 'relationships', spec.forwardName + '.js');
    return [ { id: file, payload: payload_(type, spec) } ];
  }

  // The whole model, such as foam/core/ai/dataset/AlpacaSample.js, is one
  // chunk when it fits in max characters.
  const file  = path.join(...(spec.package || '').split('.'), spec.name);
  const whole = { id: file + '.js', payload: payload_(type, spec) };
  if ( whole.payload.length <= max ) return [ whole ];

  // Otherwise each member is a chunk, such as
  // foam/core/ai/dataset/AlpacaSample/properties/instruction.js.
  const chunks = [];
  for ( const list of MEMBER_LISTS ) {
    for ( const member of spec[list] || [] ) {
      const name = memberName_(member);
      if ( SKIPPED_MEMBERS.includes(name) ) continue;

      // The member, inside its model's package, name and extends.
      const part = {};
      for ( const key of HEADER ) {
        if ( spec[key] ) part[key] = spec[key];
      }
      // Only the javaImports the member's Java uses.
      const imports = importsOf_(spec, member);
      if ( imports.length ) part.javaImports = imports;

      // The properties the member uses come along, so the chunk still shows
      // how they connect, such as an expression that updates when they change.
      const used = propertiesUsedBy_(spec, member);
      if ( list === 'properties' ) {
        part.properties = [ ...used, member ];
      } else {
        if ( used.length ) part.properties = used;
        part[list] = [ member ];
      }

      chunks.push({ id: path.join(file, list, name + '.js'), payload: payload_(type, part) });
    }
  }

  // A big model without member lists, such as a long enum, stays whole.
  if ( ! chunks.length ) return [ whole ];

  // One more chunk, foam/core/ai/dataset/AlpacaSample/model.js, keeps what
  // isn't a member, such as the model's documentation, and lists its
  // properties by class and name; each property's details are in its own
  // chunk. Its id tells it apart from a whole model, AlpacaSample.js.
  const model = {};
  for ( const [ key, value ] of Object.entries(spec) ) {
    if ( ! MEMBER_LISTS.includes(key) && key !== 'javaImports' ) model[key] = value;
  }
  if ( spec.properties && spec.properties.length ) model.properties = spec.properties.map(shortForm_);

  return [ { id: path.join(file, 'model.js'), payload: payload_(type, model) }, ...chunks ];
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
 * Standardizes how we get a member's name.
 * For example, a property has a name key, a method is a function with a name, and an action is an object with a name key.
 * Three special cases have no name key to read: a string, such as 'x' in
 * properties: [ 'x' ], is the name itself; an array, such as [ 'x', 0 ] for a
 * name and its default value, has the name first; and a property with
 * __copyFrom__: 'foam.core.notification.Notification.GROUP_ID' has the name of
 * the property it copies, found as FOAM finds it (foam/lang/EndBoot.js).
 */
function memberName_(member) {
  if ( typeof member === 'string' ) return member;
  if ( Array.isArray(member) )      return member[0];
  if ( member.name )                return member.name;
  if ( member.__copyFrom__ ) {
    const copied = member.__copyFrom__.split('.').reduce((o, key) => o && o[key], globalThis);
    return copied && copied.name;
  }
}

/**
 * The model's own properties a member uses, in the model's order: the
 * arguments of its expression, isEnabled or isAvailable, read with FOAM's
 * foam.Function.argNames, and any this.name in its code. Properties the
 * model inherits are not in its spec, so they stay names in the code.
 * Each is given only its class and name: enough to show the connection,
 * without detail that isn't about this member. Its full spec is a chunk
 * of its own.
 */
function propertiesUsedBy_(spec, member) {
  const functions = typeof member === 'function' ? [ member ] :
    typeof member === 'object' ? Object.values(member).filter(v => typeof v === 'function') :
    [];

  const names = new Set();
  if ( typeof member === 'object' ) {
    for ( const key of REACTIVE_KEYS ) {
      if ( typeof member[key] === 'function' ) {
        for ( const arg of foam.Function.argNames(member[key]) ) names.add(arg);
      }
    }
  }
  // In JavaScript: this.x, self.x, and the slot this.x$.
  for ( const f of functions ) {
    for ( const [ , name ] of f.toString().matchAll(/\b(?:this|self)\.([A-Za-z_$][\w$]*?)\$?\b/g) ) names.add(name);
  }

  // In Java: getX(), setX(...) and clearX().
  const javaNames = new Set();
  if ( typeof member === 'object' ) {
    for ( const [ key, value ] of Object.entries(member) ) {
      if ( ! /^java[A-Z]/.test(key) || typeof value !== 'string' ) continue;
      for ( const [ , name ] of value.matchAll(/\b(?:get|set|clear)([A-Z]\w*)\s*\(/g) ) javaNames.add(name);
    }
  }

  const self = memberName_(member);
  return (spec.properties || [])
    .filter(p => memberName_(p) !== self)
    .filter(p => names.has(memberName_(p)) || javaNames.has(capitalize_(memberName_(p))))
    .map(shortForm_);
}

/**
 * A property as its class and name only, such as { class: 'String', name: 'id' }.
 */
function shortForm_(property) {
  const name = memberName_(property);
  return typeof property === 'object' && property.class ? { class: property.class, name } : { name };
}

/**
 * x as in Java's getX(); foam.String.capitalize, which fails on a missing name.
 */
function capitalize_(name) {
  return typeof name === 'string' ? name.charAt(0).toUpperCase() + name.slice(1) : '';
}

/**
 * The model's javaImports this member's Java uses: those whose class name is in its javaCode, javaFactory, ...
 */
function importsOf_(spec, member) {
  if ( ! spec.javaImports || typeof member !== 'object' ) return [];

  const java = Object.keys(member)
    .filter(key => /^java[A-Z]/.test(key) && typeof member[key] === 'string')
    .map(key => member[key])
    .join('\n');

  return spec.javaImports.filter(i => {
    const name = i.split('.').pop();
    return name !== '*' && new RegExp('\\b' + name + '\\b').test(java);
  });
}

/**
 * A value as FOAM source: strings in quotes, or backticks when multi-line;
 * functions as written; a FOAM object as the code that makes it, such as
 * foam.pattern.Singleton.create() or foam.u2.ButtonStyle.PRIMARY.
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
 *   --max N      the most characters a model can have and stay one chunk; 2000 if not given
 * For example:
 *   node tools/chunk.js foam3/src/foam/u2 foam3/src/foam/dao --write --max 3000
 */
function main(args) {
  const write   = args.includes('--write');
  const maxAt   = args.indexOf('--max');
  const max     = maxAt >= 0 ? Number(args[maxAt + 1]) : 2000;
  const folders = args.filter((a, i) => ! a.startsWith('--') && args[i - 1] !== '--max');
  if ( ! folders.length ) {
    console.error('usage: node tools/chunk.js <folder>... [--write] [--max 2000]');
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

    // Cuts the model into chunks: the whole model when it fits in max
    // characters, otherwise one per member, and adds them all to chunks list.
    chunks.push(...chunksOf_(type, spec, max));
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
