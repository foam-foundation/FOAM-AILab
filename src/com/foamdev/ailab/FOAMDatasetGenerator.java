/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

package com.foamdev.ailab;

import foam.core.ai.dataset.AbstractDatasetGenerator;
import foam.lang.X;
import java.util.ArrayList;
import java.util.List;

/**
 * Turns FOAM source into training samples. A doc is cut into code blocks
 * with their heading and text (DocChunkParser); a .js file into its models,
 * or one chunk per member of a big model (ModelChunkParser); every other file
 * into chunks of up to maxChunkSize characters, at paragraph breaks.
 */
public class FOAMDatasetGenerator extends AbstractDatasetGenerator {

  public FOAMDatasetGenerator() {}
  public FOAMDatasetGenerator(X x) { super(x); }

  @Override public foam.lang.ClassInfo getClassInfo()    { return foam.lang.ClassInfoImpl.forClass(getClass()); }
  public static foam.lang.ClassInfo    getOwnClassInfo() { return foam.lang.ClassInfoImpl.forClass(FOAMDatasetGenerator.class); }

  /** Determines the category from the file's path and extension. */
  @Override
  public String categoryOf(String item) {
    if ( item.contains("/test/") )    return "test";
    if ( item.endsWith("flows.jrl") ) return "flow";

    int dot = item.lastIndexOf('.');
    switch ( dot < 0 ? "" : item.substring(dot) ) {
      case ".js":   return "js";
      case ".java": return "java";
      case ".jrl":  return "jrl";
      case ".md":   return "markdown";
      default:      return "mixed";
    }
  }

  /** Cuts docs into code with its text, JavaScript files into models and members, and everything else by size, for now. */
  @Override
  public String[] chunk(String content, String item) {
    switch ( categoryOf(item) ) {
      case "markdown": return new DocChunkParser().parse(content);
      case "js":       return new ModelChunkParser(getMaxChunkSize()).parse(content);
      // Tests get a parser of their own; until then they give no chunks.
      case "test":     return new String[0];
      default:         return chunkBySize_(content);
    }
  }

  /** Every prompt starts with who writes the samples and what FOAM is. */
  protected static final String INTRO = """
    You are an expert FOAM3 developer writing training data for a model that writes FOAM code. \
    FOAM3 is a JavaScript and Java framework: models are declared with foam.CLASS({...}), and \
    FOAM generates both the JavaScript and the Java from them.
    """;

  /** A doc chunk is a heading, the text that explains it and one example. */
  protected static final String DOC_PROMPT = """
    You will receive a section of FOAM's documentation: its heading says what it is about, its \
    text explains it, and its code block is a working example. Write up to %d instruction-answer \
    pairs that teach what this text explains, answered with code adapted from this example. \
    Each instruction names the property type, view or option from its heading and text, and how \
    the example configures it. Leave out the page's add(...) and log(...) calls, which exist only \
    on the documentation page, and use only the foam.* classes, properties and views in the example.
    """;

  /** A model chunk is a whole model, or one member shown inside its model's package, name and extends. */
  protected static final String MODEL_PROMPT = """
    You will receive one FOAM model, or one member of a bigger model (a property, method, action \
    or listener) shown inside its model's package, name and extends. Write up to %d \
    instruction-answer pairs that teach what this model or member does, answered with code \
    adapted from it. The model's package, name and extends are context, not the subject. Each \
    instruction names what the code does and the FOAM feature it uses. A method with javaCode \
    keeps its type, its args and the javaImports it needs.
    """;

  /** What every parsed chunk's samples look like: the model's habits to avoid. */
  protected static final String RULES = """
    The samples teach developers who build apps with FOAM, not FOAM itself.

    Instruction: a task that asks for code. It starts with "Write" and says "JavaScript FOAM". \
    It names the FOAM feature it teaches, such as a String property with a default value, or a \
    class that implements foam.core.ruler.RuleAction. Never a question such as "What is..." or \
    "How do...".

    Output: code only, a complete foam.CLASS({...}) or foam.ENUM({...}) that loads as it is, \
    with no prose and no ``` fence. A method's JavaScript goes in code: function(...) {...}, \
    never in body:.

    Names: the class the output writes is made up, in com.example. Every foam.* class it \
    extends, implements or uses keeps its real name: that is FOAM's API, which an app uses by \
    name. Any other class from the source is made up too, in com.example.

    Input: always "".

    Return ONLY a JSON object, with no ``` fence around it and every string escaped as JSON requires:
    {"samples": [{"instruction": "...", "input": "", "output": "..."}]}
    """;

  /** For a chunk cut by size, which says nothing about itself. */
  protected static final String GENERAL_PROMPT = """
    You will receive one chunk of real FOAM3 source (category: %s). Write up to %d \
    instruction-answer pairs that teach the FOAM patterns this chunk shows. Fewer good \
    pairs beat more weak ones; return none if the chunk shows no FOAM pattern.

    Each output is code that answers its instruction. Don't copy the chunk as it is: \
    keep only what the instruction needs, adapt it to the instruction, or generalize it, \
    so that each pair teaches one pattern.

    Return ONLY a JSON object, with no markdown around it:
    {"samples": [{"instruction": "...", "input": "...", "output": "..."}]}
    """;

  /** The intro, what this category's chunk is, then the rules every sample follows. */
  @Override
  public String buildSystemPrompt(String category) {
    int n = getSamplesPerChunk();
    switch ( category ) {
      case "markdown": return String.join("\n", INTRO, DOC_PROMPT.formatted(n), RULES);
      case "js":       return String.join("\n", INTRO, MODEL_PROMPT.formatted(n), RULES);
      default:         return String.join("\n", INTRO, GENERAL_PROMPT.formatted(category, n));
    }
  }

  /** Cuts at paragraph breaks into chunks of up to maxChunkSize characters. */
  protected String[] chunkBySize_(String content) {
    List<String>  chunks  = new ArrayList<>();
    StringBuilder current = new StringBuilder();
    for ( String paragraph : content.split("\\n\\n+") ) {
      if ( current.length() > 0 && current.length() + paragraph.length() > getMaxChunkSize() ) {
        chunks.add(current.toString().trim());
        current.setLength(0);
      }
      current.append(paragraph).append("\n\n");
    }
    if ( current.length() > 0 ) chunks.add(current.toString().trim());
    return chunks.toArray(new String[0]);
  }
}
