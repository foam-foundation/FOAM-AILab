/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

package com.foamdev.ailab;

import foam.lib.parse.*;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Cuts a FOAM doc (doc/fbe, doc/guides, doc/tutorials) into chunks, one per
 * code block: the section's heading, the text before the block, and the
 * block. A code block is a ``` fence, optionally wrapped in an <example>.
 * Text after a section's last code block, and sections without code, give
 * no chunk.
 */
public class DocChunkParser {

  /** Code languages that teach FOAM; unlabelled code is mostly JavaScript. */
  protected static final Set<String> LANGUAGES = Set.of("", "javascript", "js", "java");

  /** A code block: its language, such as javascript or "", and its code. */
  protected record Code(String language, String text) {}

  /** A code block and the text before it. */
  protected record Snippet(String text, Code code) {}

  protected final Grammar grammar_ = buildGrammar_();

  /** Returns the doc's chunks, or none when it has no code. */
  public String[] parse(String doc) {
    // Every line starts with its newline, the first one too.
    StringPStream ps = new StringPStream();
    ps.setString("\n" + doc.replace("\r\n", "\n"));

    PStream result = grammar_.parse(ps, new ParserContextImpl(), "");
    return result == null ? new String[0] : (String[]) result.value();
  }

  /** The doc's shape: sections, each a heading, then code blocks with the text before them. */
  protected Grammar buildGrammar_() {
    Grammar g = new Grammar();

    // A doc: whatever comes first, then its sections
    g.addSymbol("START", new Seq(
      g.sym("preamble"),
      new Repeat(g.sym("section"))));

    // Whatever comes before the first heading: the flow tag, the table of contents, ...
    // Ignored: it gives no chunk.
    g.addSymbol("preamble", new Repeat(g.sym("line")));

    // Any line that does not start a heading or a code block
    g.addSymbol("line", new Seq(
      new Not(new Alt(g.sym("heading"), g.sym("code"))),
      Literal.create("\n"),
      g.sym("text")));

    // ## Title
    g.addSymbol("heading", new Seq(
      Literal.create("\n"),
      new Join(new Repeat(Literal.create("#"), 1)),
      Literal.create(" "),
      g.sym("text")));

    // The rest of a line, with each <term> replaced by its word
    g.addSymbol("text", new Join(new Repeat(new Alt(
      g.sym("term"),
      new Not(Literal.create("\n"), AnyChar.instance())))));

    // <term term="X"></term> or <term term="X">X</term>
    g.addSymbol("term", new Seq(
      Literal.create("<term term=\""),
      new Join(new Until(Literal.create("\""))),
      new Join(new Until(Literal.create("</term>")))));

    // A fence, optionally wrapped in <example ...> and </example>
    g.addSymbol("code", new Seq(
      new Optional(g.sym("exampleStartTag")),
      g.sym("fence"),
      new Optional(g.sym("exampleEndTag"))));

    // <example id="...">
    g.addSymbol("exampleStartTag", new Seq(
      Literal.create("\n<example"),
      new Join(new Until(Literal.create(">")))));

    // Blank lines, ```language, the code, the closing ```
    g.addSymbol("fence", new Seq(
      new Repeat(Literal.create("\n"), 1),
      Literal.create("```"),
      g.sym("language"),
      new Join(new Until(Literal.create("```")))));

    // The rest of the opening line, such as javascript, java or nothing
    g.addSymbol("language", new Join(new Until(Literal.create("\n"))));

    // Blank lines, then </example>
    g.addSymbol("exampleEndTag", new Seq(
      new Repeat(Literal.create("\n"), 1),
      Literal.create("</example>")));

    // A heading, its snippets, then any text after the last one.
    // The text after the last snippet has no code, so it's ignored.
    g.addSymbol("section", new Seq(
      g.sym("heading"),
      new Repeat(g.sym("snippet")),
      new Repeat(g.sym("line"))));

    // A code block and the text before it: one chunk, if the code is JavaScript or Java
    g.addSymbol("snippet", new Seq(
      new Repeat(g.sym("line")),
      g.sym("code")));

    g.addAction("START", (val, x) -> {
      Object[]     v      = (Object[]) val;
      List<String> chunks = new ArrayList<>();
      for ( Object section : (Object[]) v[1] ) {
        chunks.addAll((List<String>) section);
      }
      return chunks.toArray(new String[0]);
    });

    g.addAction("line", (val, x) -> {
      Object[] v = (Object[]) val;
      return v[2];
    });

    g.addAction("heading", (val, x) -> {
      Object[] v     = (Object[]) val;
      String   title = ((String) v[3]).strip();
      return v[1] + " " + title;
    });

    g.addAction("term", (val, x) -> {
      Object[] v = (Object[]) val;
      return v[1];
    });

    // The fence, without the example tags around it
    g.addAction("code", (val, x) -> {
      Object[] v = (Object[]) val;
      return v[1];
    });

    g.addAction("fence", (val, x) -> {
      Object[] v        = (Object[]) val;
      String   language = ((String) v[2]).strip().toLowerCase();
      // The code keeps its indentation.
      String   code     = ((String) v[3]).stripTrailing();
      return new Code(language, code);
    });

    // One chunk per snippet whose code teaches FOAM
    g.addAction("section", (val, x) -> {
      Object[]     v       = (Object[]) val;
      String       heading = (String) v[0];
      List<String> chunks  = new ArrayList<>();
      for ( Object o : (Object[]) v[1] ) {
        Snippet snippet = (Snippet) o;
        String  text    = snippet.text();
        Code    code    = snippet.code();
        if ( ! LANGUAGES.contains(code.language()) ) continue;
        String chunk = heading + "\n\n" + ( text.isEmpty() ? "" : text + "\n\n" ) + "```" + code.language() + "\n" + code.text() + "\n```";
        chunks.add(chunk);
      }
      return chunks;
    });

    // The text before the code, and the code
    g.addAction("snippet", (val, x) -> {
      Object[]     v     = (Object[]) val;
      List<String> lines = new ArrayList<>();
      for ( Object line : (Object[]) v[0] ) {
        lines.add((String) line);
      }
      String text = String.join("\n", lines).strip();
      return new Snippet(text, (Code) v[1]);
    });

    return g;
  }
}
