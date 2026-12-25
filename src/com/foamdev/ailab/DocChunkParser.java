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
 * Cuts a FOAM doc (doc/fbe, doc/guides, doc/tutorials) into chunks that each
 * hold text and the code it explains. A chunk is one section with code: its
 * heading path, then the section's text and code in order. Sections without
 * code give no chunk. Code is a ``` fence or an <example>, which may hold its
 * code in a fence so GitHub shows it; an example with id="setup" goes in front
 * of the file's later chunks instead of a chunk of its own.
 */
public class DocChunkParser {

  /** Code languages that teach FOAM; unlabelled code is mostly JavaScript. */
  protected static final Set<String> LANGUAGES = Set.of("", "javascript", "js", "java");

  protected record Heading(int level, String title) {}
  protected record Code(String language, String id, String text) {}

  protected final int     maxChunkSize_;
  protected final Grammar grammar_ = buildGrammar_();

  public DocChunkParser(int maxChunkSize) { maxChunkSize_ = maxChunkSize; }

  /** Returns the doc's chunks, or none when it has no code. */
  public String[] parse(String doc) {
    // Every block starts at a new line, the first one too.
    StringPStream ps = new StringPStream();
    ps.setString("\n" + doc.replace("\r\n", "\n"));

    PStream result = grammar_.parse(ps, new ParserContextImpl(), "");
    return result == null ? new String[0] : chunks_((Object[]) result.value());
  }

  /** The doc as a series of blocks, each one starting at a new line. */
  protected Grammar buildGrammar_() {
    Grammar g = new Grammar();

    g.addSymbol("START", new Repeat(g.sym("block")));

    g.addSymbol("block", new Alt(
      g.sym("heading"),
      g.sym("fence"),
      g.sym("example"),
      g.sym("dropped"),
      g.sym("line")));

    // ## Title
    g.addSymbol("heading", new Seq(
      Literal.create("\n"),
      new Join(new Repeat(Literal.create("#"), 1, 6)),
      Literal.create(" "),
      g.sym("text")));

    // ```lang, possibly indented, up to the closing ```
    g.addSymbol("fence", new Seq1(2,
      Literal.create("\n"),
      new Repeat0(Literal.create(" ")),
      g.sym("fencedCode")));

    g.addSymbol("fencedCode", new Seq(
      Literal.create("```"),
      new Join(new Repeat(new NotChars("\n"))),
      new Join(new Until(new Seq(Literal.create("\n"), new Repeat0(Literal.create(" ")), Literal.create("```")))),
      g.sym("restOfLine")));

    // <example id="..."> code </example>, the code bare or in a fence
    g.addSymbol("example", new Seq(
      Literal.create("\n<example"),
      new Optional(new Seq1(1, Literal.create(" id=\""), new Join(new UntilLiteral("\"")))),
      new UntilLiteral(">"),
      new Alt(
        new Seq1(1, g.sym("blank"), g.sym("fencedCode"), g.sym("blank"), Literal.create("</example>")),
        new Join(new UntilLiteral("</example>"))),
      g.sym("restOfLine")));

    g.addSymbol("blank", new Repeat0(new Alt(Literal.create(" "), Literal.create("\n"))));

    // What follows a closing tag on its line, so the next block starts at a new line
    g.addSymbol("restOfLine", new Repeat0(new NotChars("\n")));

    // Not part of the text: the glossary, the flow header, the table of contents, and --- between sections
    g.addSymbol("dropped", new Alt(
      new Seq(Literal.create("\n<glossary"),  new UntilLiteral("</glossary>"),  g.sym("restOfLine")),
      new Seq(Literal.create("\n<flow"),      new UntilLiteral("/>"),           g.sym("restOfLine")),
      new Seq(Literal.create("\n<tocconfig"), new UntilLiteral("</tocconfig>"), g.sym("restOfLine")),
      new Seq(Literal.create("\n<toc"),       new UntilLiteral("</toc>"),       g.sym("restOfLine")),
      new Seq(Literal.create("\n---"),        new Not(new NotChars("\n")))));

    g.addSymbol("line", new Seq1(1, Literal.create("\n"), g.sym("text")));

    // The rest of a line, with each <term> replaced by its word
    g.addSymbol("text", new Join(new Repeat(new Alt(g.sym("term"), new NotChars("\n")))));

    // <term term="X"></term> or <term term="X">X</term>
    g.addSymbol("term", new Seq1(1,
      Literal.create("<term term=\""),
      new Join(new UntilLiteral("\"")),
      new UntilLiteral("</term>")));

    g.addAction("heading", (val, x) -> {
      Object[] v = (Object[]) val;
      return new Heading(((String) v[1]).length(), ((String) v[3]).strip());
    });

    g.addAction("fencedCode", (val, x) -> {
      Object[] v        = (Object[]) val;
      String   info     = ((String) v[1]).strip().toLowerCase();
      int      space    = info.indexOf(' ');
      String   language = space < 0 ? info : info.substring(0, space);
      // Until's value starts with the newline after the opening line; the code keeps its indentation.
      String   text     = (String) v[2];
      return new Code(language, "", ( text.startsWith("\n") ? text.substring(1) : text ).stripTrailing());
    });

    g.addAction("example", (val, x) -> {
      Object[] v  = (Object[]) val;
      String   id = v[1] == null ? "" : (String) v[1];
      if ( v[3] instanceof Code c ) return new Code(c.language(), id, c.text());
      return new Code("javascript", id, ((String) v[3]).strip());
    });

    g.addAction("dropped", (val, x) -> null);

    return g;
  }

  /** Groups the blocks into sections under their heading path, and each section with code into chunks. */
  protected String[] chunks_(Object[] blocks) {
    List<String>  chunks  = new ArrayList<>();
    String[]      path    = new String[7];
    List<Object>  section = new ArrayList<>();
    StringBuilder setup   = new StringBuilder();

    for ( Object block : blocks ) {
      if ( block instanceof Heading h ) {
        addChunks_(chunks, path, section, setup);
        section.clear();
        path[h.level()] = "#".repeat(h.level()) + " " + h.title();
        for ( int i = h.level() + 1 ; i < path.length ; i++ ) path[i] = null;
      } else if ( block instanceof Code c && "setup".equals(c.id()) ) {
        setup.append(fence_(c)).append("\n\n");
      } else if ( block != null ) {
        section.add(block);
      }
    }
    addChunks_(chunks, path, section, setup);

    return chunks.toArray(new String[0]);
  }

  /** Adds a section's chunks, cut between a code block and the text after it when over maxChunkSize. */
  protected void addChunks_(List<String> chunks, String[] path, List<Object> section, StringBuilder setup) {
    // A piece is the text before a code block, and the block.
    List<String>  pieces  = new ArrayList<>();
    StringBuilder piece   = new StringBuilder();
    boolean       hasCode = false;

    for ( Object block : section ) {
      if ( block instanceof Code c ) {
        if ( ! LANGUAGES.contains(c.language()) ) continue;
        piece.append(fence_(c)).append("\n\n");
        pieces.add(piece.toString());
        piece.setLength(0);
        hasCode = true;
      } else {
        String line = (String) block;
        // One blank line between paragraphs, wherever a dropped tag left more.
        if ( line.isBlank() && ( piece.length() == 0 || piece.toString().endsWith("\n\n") ) ) continue;
        piece.append(line.isBlank() ? "" : line).append("\n");
      }
    }
    if ( ! hasCode ) return;
    // Text after the last code block stays with it.
    if ( ! piece.toString().isBlank() ) pieces.set(pieces.size() - 1, pieces.get(pieces.size() - 1) + piece);

    StringBuilder header = new StringBuilder();
    for ( String p : path ) {
      if ( p == null ) continue;
      if ( header.length() > 0 ) header.append(" > ");
      header.append(p);
    }
    header.append("\n\n").append(setup);

    StringBuilder chunk = new StringBuilder();
    for ( String p : pieces ) {
      if ( chunk.length() > 0 && header.length() + chunk.length() + p.length() > maxChunkSize_ ) {
        chunks.add((header + chunk.toString()).strip());
        chunk.setLength(0);
      }
      chunk.append(p);
    }
    chunks.add((header + chunk.toString()).strip());
  }

  /** The code in a ``` fence; an unlabelled block stays unlabelled. */
  protected String fence_(Code c) {
    return "```" + c.language() + "\n" + c.text() + "\n```";
  }
}
