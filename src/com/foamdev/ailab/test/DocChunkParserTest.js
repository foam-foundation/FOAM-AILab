/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The docs below are Java text blocks; each backtick of a fence is escaped for the JavaScript template string.
foam.CLASS({
  package: 'com.foamdev.ailab.test',
  name: 'DocChunkParserTest',
  extends: 'foam.core.test.Test',

  documentation: `A doc gives one chunk per code block: the section's heading, the text
    before the block, and the block. A fence may be wrapped in an example; sections
    without code, and text after the last code block, give no chunk.`,

  javaImports: [
    'com.foamdev.ailab.DocChunkParser'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        String[] chunks = new DocChunkParser().parse(fbeDoc());
        expect(chunks.length, 2, "one chunk per example; the sections without code give none");
        expect(chunks[0], """
          ## Setup

          \`\`\`javascript
          var M = 1;
          \`\`\`""",
          "an example with no text before it");
        expect(chunks[1], """
          ## Section A

          Uses DAO here.

          \`\`\`javascript
          log(M);
          \`\`\`""",
          "the heading, the text with each term as its word, and the code without the example tags");

        chunks = new DocChunkParser().parse(guideSection());
        expect(chunks.length, 2, "one chunk per code block that teaches FOAM; bash is left out");
        expect(chunks[0], """
          ## G

          Text one.

          \`\`\`js
          code1
          \`\`\`""",
          "a fence keeps its language");
        expect(chunks[1], """
          ## G

          \`\`\`
          # not a heading
          \`\`\`""",
          "an unlabelled fence stays unlabelled, a # inside code is not a heading, and text after the last block is left out");
      `
    },
    {
      name: 'fbeDoc',
      documentation: 'A FOAM by Example page: doc tags, two examples, a section without code, and a glossary.',
      type: 'String',
      javaCode: `
        return """
          <flow name="be:doc"/>

          <tocconfig index></tocconfig>

          # Doc

          Intro with <term term="FObject"></term>.

          <toc></toc>

          ## Setup

          <example id="setup">

          \`\`\`javascript
          var M = 1;
          \`\`\`

          </example>

          ## Section A

          Uses <term term="DAO">DAO</term> here.

          <example id="a">

          \`\`\`javascript
          log(M);
          \`\`\`

          </example>

          ---

          ## Text only

          Nothing to run.

          <glossary>
            <def term="DAO" definition="d"></def>
          </glossary>
          """;
      `
    },
    {
      name: 'guideSection',
      documentation: 'A guide section with a js, a bash and an unlabelled fence, and text after the last one.',
      type: 'String',
      javaCode: `
        return """
          ## G

          Text one.

          \`\`\`js
          code1
          \`\`\`

          Middle.

          \`\`\`bash
          ls
          \`\`\`

          \`\`\`
          # not a heading
          \`\`\`

          After.
          """;
      `
    }
  ]
});
