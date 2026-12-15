/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.foamdev.ailab',
  name: 'FoamDatasetGenerator',
  extends: 'foam.core.ai.dataset.AbstractDatasetGenerator',

  documentation: `
    Turns FOAM source into training samples. A .js file is split into one
    chunk per model; every other file into chunks of about maxChunkSize
    characters, at paragraph breaks.
  `,

  javaImports: [
    'java.util.ArrayList',
    'java.util.List',
    'java.util.regex.Pattern'
  ],

  javaCode: `
    // Where a model starts: foam.CLASS(, foam.INTERFACE( or foam.ENUM( at the start of a line.
    private static final Pattern MODEL_START = Pattern.compile("(?=\\\\nfoam\\\\.(CLASS|INTERFACE|ENUM)\\\\()");
    private static final Pattern PARAGRAPH   = Pattern.compile("\\\\n\\\\n+");
  `,

  methods: [
    {
      name: 'categoryOf',
      javaCode: `
        if ( item.endsWith(".js") )   return "js";
        if ( item.endsWith(".java") ) return "java";
        if ( item.endsWith(".md") )   return "markdown";
        return "other";
      `
    },
    {
      name: 'chunk',
      javaCode: `
        if ( ! item.endsWith(".js") ) return chunkBySize_(content);

        List<String> models = new ArrayList<>();
        for ( String part : MODEL_START.split(content) ) {
          // The part before the first model is the licence header: skip it.
          if ( part.trim().startsWith("foam.") ) models.add(part.trim());
        }
        return models.isEmpty() ? chunkBySize_(content) : models.toArray(new String[0]);
      `
    },
    {
      name: 'chunkBySize_',
      type: 'String[]',
      args: 'String content',
      javaCode: `
        List<String>  chunks  = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        for ( String paragraph : PARAGRAPH.split(content) ) {
          if ( current.length() > 0 && current.length() + paragraph.length() > getMaxChunkSize() ) {
            chunks.add(current.toString().trim());
            current.setLength(0);
          }
          current.append(paragraph).append("\\n\\n");
        }
        if ( current.length() > 0 ) chunks.add(current.toString().trim());
        return chunks.toArray(new String[0]);
      `
    },
    {
      name: 'buildSystemPrompt',
      javaCode: `
        return String.format(
          "You are an expert FOAM3 developer writing training data. FOAM3 is a JavaScript and Java " +
          "framework: models are declared with foam.CLASS({...}), and FOAM generates both the " +
          "JavaScript and the Java from them.\\n\\n" +
          "You will receive one chunk of real FOAM3 source (category: %s). Write up to %d " +
          "instruction-answer pairs that teach the FOAM patterns this chunk shows. Fewer good " +
          "pairs beat more weak ones; return none if the chunk shows no FOAM pattern.\\n\\n" +
          "Return ONLY a JSON object, with no markdown around it:\\n" +
          "{\\"samples\\": [{\\"instruction\\": \\"...\\", \\"input\\": \\"...\\", \\"output\\": \\"...\\"}]}",
          category, getSamplesPerChunk());
      `
    }
  ]
});
