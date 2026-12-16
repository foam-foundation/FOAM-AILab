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
 * Turns FOAM source into training samples. A .js file is cut into one chunk
 * per definition; every other file into chunks of up to maxChunkSize
 * characters, at paragraph breaks.
 */
public class FOAMDatasetGenerator extends AbstractDatasetGenerator {

  public FOAMDatasetGenerator() {}
  public FOAMDatasetGenerator(X x) { super(x); }

  @Override public foam.lang.ClassInfo getClassInfo()    { return foam.lang.ClassInfoImpl.forClass(getClass()); }
  public static foam.lang.ClassInfo    getOwnClassInfo() { return foam.lang.ClassInfoImpl.forClass(FOAMDatasetGenerator.class); }

  @Override
  public foam.lang.FObject fclone() {
    FOAMDatasetGenerator clone = new FOAMDatasetGenerator(getX());
    clone.copyFrom(this);
    return clone;
  }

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

  /** Cuts JavaScript files per definition, and everything else by size, for now. */
  @Override
  public String[] chunk(String content, String item) {
    switch ( categoryOf(item) ) {
      case "js": return chunkModels_(content);
      default:   return chunkBySize_(content);
    }
  }

  /** Asks the LLM for samples that teach the FOAM patterns a chunk shows. */
  @Override
  public String buildSystemPrompt(String category) {
    return String.format(
      "You are an expert FOAM3 developer writing training data. FOAM3 is a JavaScript and Java " +
      "framework: models are declared with foam.CLASS({...}), and FOAM generates both the " +
      "JavaScript and the Java from them.\n\n" +
      "You will receive one chunk of real FOAM3 source (category: %s). Write up to %d " +
      "instruction-answer pairs that teach the FOAM patterns this chunk shows. Fewer good " +
      "pairs beat more weak ones; return none if the chunk shows no FOAM pattern.\n\n" +
      "Each output is code that answers its instruction. Don't copy the chunk as it is: " +
      "keep only what the instruction needs, adapt it to the instruction, or generalize it, " +
      "so that each pair teaches one pattern.\n\n" +
      "Return ONLY a JSON object, with no markdown around it:\n" +
      "{\"samples\": [{\"instruction\": \"...\", \"input\": \"...\", \"output\": \"...\"}]}",
      category, getSamplesPerChunk());
  }

  /** Cuts JavaScript at each FOAM definition, so each chunk holds one. */
  protected String[] chunkModels_(String content) {
    // Split where a definition starts, such as foam.CLASS( or foam.ENUM(, at the start of a line.
    String[] parts = content.split("(?=\\nfoam\\.(CLASS|INTERFACE|ENUM|RELATIONSHIP|LIB|FSM|ALANG|RULE_PREDICATE|SCRIPT)\\s*\\()");

    List<String> models = new ArrayList<>();
    for ( String part : parts ) {
      // The part before the first definition is the licence header: skip it.
      if ( part.trim().startsWith("foam.") ) models.add(part.trim());
    }
    return models.isEmpty() ? chunkBySize_(content) : models.toArray(new String[0]);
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
