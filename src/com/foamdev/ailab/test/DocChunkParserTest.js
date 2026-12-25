/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.foamdev.ailab.test',
  name: 'DocChunkParserTest',
  extends: 'foam.core.test.Test',

  documentation: `A doc gives one chunk per section with code: its heading path, then its
    text and code in order. Doc tags are gone, examples and fences are both code, and
    a long section is cut between a code block and the text after it.`,

  javaImports: [
    'com.foamdev.ailab.DocChunkParser'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        // A code fence, built here since a template string would need each backtick escaped.
        String F = String.valueOf((char) 96).repeat(3);

        String fbe =
          "<flow name=\\"be:doc\\"/>\\n\\n" +
          "<tocconfig index></tocconfig>\\n\\n" +
          "# Doc\\n\\n" +
          "Intro with <term term=\\"FObject\\"></term>.\\n\\n" +
          "<toc></toc>\\n\\n" +
          "## Setup\\n\\n" +
          "<example id=\\"setup\\">\\n\\n" + F + "javascript\\nvar M = 1;\\n" + F + "\\n\\n</example>\\n\\n" +
          "## Section A\\n\\n" +
          "Uses <term term=\\"DAO\\">DAO</term> here.\\n\\n" +
          "<example id=\\"a\\">\\nlog(M);\\n</example>\\n\\n" +
          "---\\n\\n" +
          "## Text only\\n\\n" +
          "Nothing to run.\\n\\n" +
          "<glossary>\\n  <def term=\\"DAO\\" definition=\\"d\\"></def>\\n</glossary>\\n";

        String[] chunks = new DocChunkParser(2000).parse(fbe);
        expect(chunks.length, 1, "one chunk: the setup and the text-only sections give none");
        expect(chunks[0],
          "# Doc > ## Section A\\n\\n" +
          F + "javascript\\nvar M = 1;\\n" + F + "\\n\\n" +
          "Uses DAO here.\\n\\n" +
          F + "javascript\\nlog(M);\\n" + F,
          "heading path, then the setup, the text with each term as its word, the example fenced once, and no ---");

        String guide =
          "## G\\n\\n" +
          "Text one.\\n\\n" +
          F + "js\\ncode1\\n" + F + "\\n\\n" +
          "Middle.\\n\\n" +
          F + "bash\\nls\\n" + F + "\\n\\n" +
          F + "\\n# not a heading\\n" + F + "\\n\\n" +
          "After.\\n";

        chunks = new DocChunkParser(2000).parse(guide);
        expect(chunks.length, 1, "a section with several code blocks is one chunk");
        expect(chunks[0],
          "## G\\n\\n" +
          "Text one.\\n\\n" + F + "js\\ncode1\\n" + F + "\\n\\n" +
          "Middle.\\n\\n" + F + "\\n# not a heading\\n" + F + "\\n\\n" +
          "After.",
          "fences stay as written, bash is left out, and a # inside code is not a heading");

        chunks = new DocChunkParser(40).parse(guide);
        expect(chunks.length, 2, "an over-size section is cut between a code block and the text after it");
        expect(chunks[0], "## G\\n\\nText one.\\n\\n" + F + "js\\ncode1\\n" + F, "the first piece");
        expect(chunks[1], "## G\\n\\nMiddle.\\n\\n" + F + "\\n# not a heading\\n" + F + "\\n\\nAfter.",
          "the second piece keeps the heading path");
      `
    }
  ]
});
