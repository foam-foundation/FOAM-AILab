/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The models below are Java text blocks; each backtick is escaped for the JavaScript template string.
foam.CLASS({
  package: 'com.foamdev.ailab.test',
  name: 'ModelChunkParserTest',
  extends: 'foam.core.test.Test',

  documentation: `A model that fits is one chunk, as written. A bigger one gives one chunk
    per member: the model's package, name and extends, its javaImports when the member has
    Java, and that member. Machinery members, refinements, scripts, FOAM internals and
    tests give no chunk.`,

  javaImports: [
    'com.foamdev.ailab.ModelChunkParser'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        String[] chunks = new ModelChunkParser(2000).parse(smallModel());
        expect(chunks.length, 1, "a model that fits is one chunk");
        expect(chunks[0], """
          foam.CLASS({
            package: 'com.example',
            name: 'Point',
            properties: [ 'x', 'y' ]
          });""",
          "the model as written");

        chunks = new ModelChunkParser(300).parse(bigModel());
        expect(chunks.length, 3, "one chunk per member; the installInClass method gives none");
        expect(chunks[0], """
          foam.CLASS({
            package: 'com.example',
            name: 'Invoice',
            properties: [
              {
                class: 'Long',
                name: 'amount'
              },
            ]
          });""",
          "the model's package and name, then one property");
        expect(chunks[1], """
          foam.CLASS({
            package: 'com.example',
            name: 'Invoice',
            properties: [
              {
                class: 'String',
                name: 'status',
                // don't count this brace: {
                value: 'NEW'
              }
            ]
          });""",
          "a comment with a quote and a brace changes nothing");
        expect(chunks[2], """
          foam.CLASS({
            package: 'com.example',
            name: 'Invoice',
            javaImports: [
              'java.util.List'
            ],
            methods: [
              {
                name: 'total',
                type: 'Long',
                javaCode: \`
                  if ( getAmount() > 0 ) { return getAmount(); }
                  return 0;
                \`
              },
            ]
          });""",
          "a javaCode method also comes with its model's javaImports, braces and all");

        chunks = new ModelChunkParser(2000).parse(skippedModels());
        expect(chunks.length, 0, "refinements, scripts, FOAM internals and tests give no chunk");
      `
    },
    {
      name: 'smallModel',
      documentation: 'A model small enough to be one chunk.',
      type: 'String',
      javaCode: `
        return """
          foam.CLASS({
            package: 'com.example',
            name: 'Point',
            properties: [ 'x', 'y' ]
          });
          """;
      `
    },
    {
      name: 'bigModel',
      documentation: 'A licence header, then a model with two properties, a javaCode method and an installInClass method.',
      type: 'String',
      javaCode: `
        return """
          /**
           * @license
           */

          foam.CLASS({
            package: 'com.example',
            name: 'Invoice',
            javaImports: [
              'java.util.List'
            ],
            documentation: 'An invoice.',

            properties: [
              {
                class: 'Long',
                name: 'amount'
              },
              {
                class: 'String',
                name: 'status',
                // don't count this brace: {
                value: 'NEW'
              }
            ],

            methods: [
              {
                name: 'total',
                type: 'Long',
                javaCode: \`
                  if ( getAmount() > 0 ) { return getAmount(); }
                  return 0;
                \`
              },
              function installInClass(cls) {
                cls.x = 1;
              }
            ]
          });
          """;
      `
    },
    {
      name: 'skippedModels',
      documentation: 'A refinement, a script, a FOAM internal and a test.',
      type: 'String',
      javaCode: `
        return """
          foam.CLASS({
            package: 'com.example',
            name: 'PointRefinement',
            refines: 'com.example.Point'
          });

          foam.SCRIPT({
            package: 'com.example',
            name: 'Setup',
            code: function() {}
          });

          foam.CLASS({
            package: 'foam.lang',
            name: 'Internal'
          });

          foam.CLASS({
            package: 'com.example',
            name: 'PointTest',
            extends: 'foam.core.test.Test'
          });
          """;
      `
    }
  ]
});
