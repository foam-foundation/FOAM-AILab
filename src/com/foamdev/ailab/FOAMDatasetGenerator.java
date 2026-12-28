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
import java.util.Map;
import static java.util.Map.entry;

/**
 * Turns FOAM source into training samples. A doc is cut into code blocks
 * with their heading and text (DocChunkParser); a .js file is already one
 * chunk, written to build/chunks by tools/chunk.js; every other file is cut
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

  /** Cuts docs into code with its text, and everything else by size, for now; a .js file from build/chunks is one chunk. */
  @Override
  public String[] chunk(String content, String item) {
    switch ( categoryOf(item) ) {
      case "markdown": return new DocChunkParser().parse(content);
      case "js":       return new String[] { content };
      // Tests get a parser of their own; until then they give no chunks.
      case "test":     return new String[0];
      default:         return chunkBySize_(content);
    }
  }

  /**
   * The parts every system prompt is built from, by name. {n} is the number
   * of samples asked for per chunk, {category} the chunk's category.
   */
  protected static final Map<String, String> PROMPT_PARTS = Map.ofEntries(

    // Who writes the samples and what FOAM is: every prompt starts with it.
    entry("intro", """
      You are an expert FOAM3 developer writing training data for a model that writes FOAM code. \
      FOAM3 is a JavaScript and Java framework: models are declared with foam.CLASS({...}), and \
      FOAM generates both the JavaScript and the Java from them.
      """),

    // What the chunk is, and what to write from it: one per kind of chunk.
    entry("doc chunk", """
      You will receive a section of FOAM's documentation: its heading says what it is about, its \
      text explains it, and its code block is a working example. Write up to {n} instruction-answer \
      pairs that teach what this text explains, answered with code adapted from this example. \
      Each instruction names the property type, view or option from its heading and text, and how \
      the example configures it. Leave out the page's add(...) and log(...) calls, which exist only \
      on the documentation page, and use only the foam.* classes, properties and views in the example.
      """),
    entry("model chunk", """
      You will receive one whole FOAM model, or a relationship between two models. Write up to {n} \
      instruction-answer pairs that teach what this code does and how its parts work together, \
      answered with code adapted from it. Each instruction names what the code does and the FOAM \
      feature it uses. A method with javaCode keeps its type, its args and the javaImports it needs.

      Each pair teaches one pattern from it, such as an expression, an action with isEnabled, or a \
      javaFactory. Don't copy the model as it is: the output is a short model with only what that \
      pattern needs, adapted to the instruction.

      Fewer good pairs beat more weak ones; return none if the model shows no FOAM pattern. Never \
      invent methods, properties or FOAM functions that aren't in the source.
      """),
    entry("chunk cut by size", """
      You will receive one chunk of real FOAM3 source (category: {category}). Write up to {n} \
      instruction-answer pairs that teach the FOAM patterns this chunk shows. Fewer good \
      pairs beat more weak ones; return none if the chunk shows no FOAM pattern.

      Each output is code that answers its instruction. Don't copy the chunk as it is: \
      keep only what the instruction needs, adapt it to the instruction, or generalize it, \
      so that each pair teaches one pattern.

      Return ONLY a JSON object, with no markdown around it:
      {"samples": [{"instruction": "...", "input": "...", "output": "..."}]}
      """),

    // Words FOAM gives its own meaning, for the categories whose chunks use them.
    entry("term: action", """
      FOAM term, action: in a model's actions: [...], an action is a button or menu item; its \
      code runs when it is clicked, and isEnabled and isAvailable decide when it can be clicked \
      or seen. A rule's action is something else: see the rule action.
      """),
    entry("term: rule action", """
      FOAM term, rule action: a foam.core.ruler.Rule's action is a model that implements \
      foam.core.ruler.RuleAction, and the rule names it by class, as in \
      "action": { "class": "foam.core.referral.BuildReferralCodeURLRuleAction" }. Its \
      applyAction(x, obj, oldObj, ruler, rule, agency) runs on the server when an object put to \
      or removed from the rule's DAO (daoKey) matches its predicate, so it is always Java: \
      applyAction has javaCode, never code. It is not a button; never mix it with a model's \
      actions.
      """),

    // What every sample from a doc or a model looks like: the LLM's habits to avoid.
    entry("sample rules", """
      The samples teach developers who build apps with FOAM, not FOAM itself.

      Instruction: a task that asks for code. It starts with "Write a FOAM model" (or "Write a \
      FOAM enum", "Write a FOAM relationship") and never calls it a Java or JavaScript class: FOAM \
      generates both from the model. It names the FOAM feature it teaches, such as a String \
      property with a default value, or a model that implements foam.core.ruler.RuleAction. Never \
      a question such as "What is..." or "How do...".

      Java: strings under keys that start with java, such as javaCode, are Java code. A method \
      keeps the language it has in the source: javaCode stays javaCode, code stays code. An \
      override of a method that has only javaCode is written in javaCode.

      Output: code only, a complete foam.CLASS({...}), foam.ENUM({...}) or foam.RELATIONSHIP({...}) \
      that loads as it is, with no prose and no ``` fence. A method's JavaScript goes in \
      code: function(...) {...}, never in body:.

      Names: the class the output writes is made up, in com.example. Every foam.* class it \
      extends, implements or uses keeps its real name: that is FOAM's API, which an app uses by \
      name. Any other class from the source is made up too, in com.example.

      Input: always "".

      Return ONLY a JSON object, with no ``` fence around it and every string escaped as JSON requires:
      {"samples": [{"instruction": "...", "input": "", "output": "..."}]}
      """)
  );

  /** Each category's system prompt: the names of its parts, in order. */
  protected static final Map<String, List<String>> PROMPTS = Map.of(
    "markdown", List.of("intro", "doc chunk", "sample rules"),
    "js",       List.of("intro", "term: action", "term: rule action", "model chunk", "sample rules"),
    "jrl",      List.of("intro", "term: rule action", "chunk cut by size"),
    "other",    List.of("intro", "chunk cut by size")
  );

  /** The category's parts joined, with {n} and {category} filled in. */
  @Override
  public String buildSystemPrompt(String category) {
    List<String>  names  = PROMPTS.getOrDefault(category, PROMPTS.get("other"));
    StringBuilder prompt = new StringBuilder();
    for ( String name : names ) prompt.append(PROMPT_PARTS.get(name)).append("\n");
    return prompt.toString()
      .replace("{n}", String.valueOf(getSamplesPerChunk()))
      .replace("{category}", category);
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
