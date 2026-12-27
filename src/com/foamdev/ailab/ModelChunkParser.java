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
 * Cuts FOAM model files (foam.CLASS, foam.ENUM, ...) into chunks, using
 * foam3's code style rather than JavaScript syntax: a definition ends at a
 * line "})", its keys are indented two spaces, and the members of its
 * properties, methods, actions and listeners four. A definition that fits in
 * maxChunkSize is one chunk; a bigger one gives one chunk per member: the
 * model's package, name and extends, its javaImports when the member has
 * Java, and that member. Refinements, scripts, FOAM internals,
 * tests and FOAM machinery members give no chunk.
 */
public class ModelChunkParser {

  /** Lists whose members become chunks of their own. */
  protected static final Set<String> MEMBER_LISTS = Set.of("properties", "methods", "actions", "listeners");

  /** The keys each member chunk repeats, kept few so the member stays the subject; javaImports only for a member with Java. */
  protected static final Set<String> HEADER = Set.of("package", "name", "extends");

  /** FOAM's own code, not how an app uses FOAM. */
  protected static final Set<String> SKIPPED_KINDS    = Set.of("SCRIPT", "LIB", "POM");
  protected static final Set<String> SKIPPED_PACKAGES = Set.of(
    "foam.lang", "foam.java", "foam.parse", "foam.lib.parse", "foam.lib.json", "foam.box", "foam.mlang", "foam.core.boot");
  protected static final Set<String> SKIPPED_MEMBERS  = Set.of("installInClass", "installInProto", "buildJavaClass");

  /** A line of a definition other than a member list: a key and its value, or a blank or comment line. */
  protected record Field(String key, String raw) {}

  /** properties, methods, actions or listeners, with each member's text. */
  protected record MemberList(String name, String raw, List<String> members) {}

  protected final int     maxChunkSize_;
  protected final Grammar grammar_ = buildGrammar_();

  public ModelChunkParser(int maxChunkSize) { maxChunkSize_ = maxChunkSize; }

  /** Returns the file's chunks, or none when it has no definition worth teaching. */
  public String[] parse(String file) {
    // Every line starts with its newline, the first one too.
    StringPStream ps = new StringPStream();
    ps.setString("\n" + file.replace("\r\n", "\n"));

    PStream result = grammar_.parse(ps, new ParserContextImpl(), "");
    return result == null ? new String[0] : (String[]) result.value();
  }

  /** The file's shape: definitions, each a list of keys, some holding members. */
  protected Grammar buildGrammar_() {
    Grammar g = new Grammar();

    g.addSymbol("START", new Repeat(new Alt(g.sym("definition"), g.sym("line"))));

    // foam.CLASS({ ... }), up to a line that starts with })
    g.addSymbol("definition", new Seq(
      Literal.create("\nfoam."),
      new Join(new Repeat(new Not(Literal.create("("), AnyChar.instance()), 1)),
      Literal.create("({"),
      g.sym("text"),
      new Repeat(new Alt(g.sym("memberList"), g.sym("field"), g.sym("otherLine"))),
      Literal.create("\n})"),
      g.sym("text")));

    //   properties: [ members ]
    g.addSymbol("memberList", new Seq(
      Literal.create("\n  "),
      new Alt(Literal.create("properties"), Literal.create("methods"), Literal.create("actions"), Literal.create("listeners")),
      Literal.create(": ["),
      g.sym("text"),
      new Repeat(g.sym("member")),
      Literal.create("\n  ]"),
      g.sym("text")));

    // A member starts at four spaces and runs until the next one or the end of its list
    g.addSymbol("member", new Seq(
      g.sym("memberStart"),
      g.sym("text"),
      new Join(new Repeat(g.sym("memberLine")))));

    // Four spaces, then anything but a closing bracket, such as { or function
    g.addSymbol("memberStart", new Seq(
      Literal.create("\n    "),
      new Not(new Alt(Literal.create(" "), Literal.create("}"), Literal.create("]"), Literal.create(")")))));

    g.addSymbol("memberLine", new Seq(
      new Not(new Alt(Literal.create("\n  ]"), g.sym("memberStart"), Literal.create("\n})"))),
      Literal.create("\n"),
      g.sym("text")));

    // A key at two spaces and its value, which runs until the next key
    g.addSymbol("field", new Seq(
      g.sym("keyStart"),
      g.sym("text"),
      new Join(new Repeat(g.sym("fieldLine")))));

    //   key:
    g.addSymbol("keyStart", new Seq(
      Literal.create("\n  "),
      new Join(new Repeat(new Not(new Alt(Literal.create(":"), Literal.create(" "), Literal.create("\n")), AnyChar.instance()), 1)),
      Literal.create(":")));

    g.addSymbol("fieldLine", new Seq(
      new Not(new Alt(g.sym("keyStart"), Literal.create("\n})"))),
      Literal.create("\n"),
      g.sym("text")));

    // A blank or comment line between keys
    g.addSymbol("otherLine", new Seq(
      new Not(new Alt(g.sym("keyStart"), Literal.create("\n})"))),
      Literal.create("\n"),
      g.sym("text")));

    // Any line outside a definition, such as the licence header
    g.addSymbol("line", new Seq(
      Literal.create("\n"),
      g.sym("text")));

    // The rest of a line
    g.addSymbol("text", new Join(new Repeat(new Not(Literal.create("\n"), AnyChar.instance()))));

    g.addAction("START", (val, x) -> {
      List<String> chunks = new ArrayList<>();
      for ( Object o : (Object[]) val ) {
        if ( o instanceof List ) chunks.addAll((List<String>) o);
      }
      return chunks.toArray(new String[0]);
    });

    g.addAction("definition", (val, x) -> {
      Object[] v = (Object[]) val;
      return chunks_((String) v[1], (String) v[3], (Object[]) v[4], (String) v[6]);
    });

    g.addAction("memberList", (val, x) -> {
      Object[]     v       = (Object[]) val;
      String       name    = (String) v[1];
      List<String> members = new ArrayList<>();
      StringBuilder raw    = new StringBuilder("\n  " + name + ": [" + v[3]);
      for ( Object o : (Object[]) v[4] ) {
        members.add((String) o);
        raw.append((String) o);
      }
      raw.append("\n  ]").append((String) v[6]);
      return new MemberList(name, raw.toString(), members);
    });

    // The member's text, from its first line to its last
    g.addAction("member", (val, x) -> {
      Object[] v = (Object[]) val;
      String   member = "\n    " + v[1] + v[2];
      return member.stripTrailing();
    });

    g.addAction("field", (val, x) -> {
      Object[] v   = (Object[]) val;
      Object[] key = (Object[]) v[0];
      String   raw = "\n  " + key[1] + ":" + v[1] + v[2];
      return new Field((String) key[1], raw.stripTrailing());
    });

    // A line as written: Not matches nothing and leaves the previous value in its slot, so skip v[0]
    g.addAction("memberLine", (val, x) -> {
      Object[] v = (Object[]) val;
      return "\n" + v[2];
    });

    g.addAction("fieldLine", (val, x) -> {
      Object[] v = (Object[]) val;
      return "\n" + v[2];
    });

    g.addAction("otherLine", (val, x) -> {
      Object[] v = (Object[]) val;
      return new Field("", ("\n" + v[2]).stripTrailing());
    });

    return g;
  }

  /**
   * A definition's chunks: the whole definition when it fits, otherwise its
   * header and one member per chunk. None for code that is FOAM's own.
   */
  protected List<String> chunks_(String kind, String start, Object[] entries, String end) {
    List<String> chunks = new ArrayList<>();

    String pkg = value_(entries, "package");
    if ( SKIPPED_KINDS.contains(kind) )                     return chunks;
    if ( ! value_(entries, "refines").isEmpty() )           return chunks;
    if ( value_(entries, "extends").startsWith("foam.lang.") ) return chunks;
    if ( value_(entries, "name").endsWith("Test") )         return chunks;
    for ( String p : SKIPPED_PACKAGES ) {
      if ( pkg.equals(p) || pkg.startsWith(p + ".") ) return chunks;
    }

    StringBuilder whole       = new StringBuilder("foam." + kind + "({" + start);
    StringBuilder header      = new StringBuilder("foam." + kind + "({" + start);
    String        javaImports = "";
    for ( Object o : entries ) {
      if ( o instanceof Field f ) {
        whole.append(f.raw());
        if ( HEADER.contains(f.key()) )        header.append(f.raw());
        if ( f.key().equals("javaImports") ) javaImports = f.raw();
      } else {
        whole.append(((MemberList) o).raw());
      }
    }
    whole.append("\n})").append(end);

    if ( whole.length() <= maxChunkSize_ ) {
      chunks.add(whole.toString());
      return chunks;
    }

    for ( Object o : entries ) {
      if ( ! ( o instanceof MemberList list ) ) continue;
      for ( String member : list.members() ) {
        if ( member.strip().startsWith("//") || isMachinery_(member) ) continue;
        String imports = hasJava_(member) ? javaImports : "";
        String chunk   = header + imports + "\n  " + list.name() + ": [" + member + "\n  ]\n});";
        chunks.add(chunk);
      }
    }

    // A big definition without member lists, such as a long enum, stays whole.
    if ( chunks.isEmpty() ) chunks.add(whole.toString());
    return chunks;
  }

  /** A key's value without its quotes and comma, such as foam.u2.View for extends; "" if absent. */
  protected String value_(Object[] entries, String key) {
    for ( Object o : entries ) {
      if ( o instanceof Field f && f.key().equals(key) ) {
        String value = f.raw().substring(f.raw().indexOf(':') + 1).strip();
        if ( value.endsWith(",") ) value = value.substring(0, value.length() - 1);
        return value.replace("'", "").replace("\"", "").strip();
      }
    }
    return "";
  }

  /** True for a member with Java in it, such as javaCode or javaFactory: "java" followed by a capital. */
  protected boolean hasJava_(String member) {
    for ( int i = member.indexOf("java") ; i >= 0 ; i = member.indexOf("java", i + 1) ) {
      if ( i + 4 < member.length() && Character.isUpperCase(member.charAt(i + 4)) ) return true;
    }
    return false;
  }

  /** True for a member that is FOAM machinery, such as installInClass. */
  protected boolean isMachinery_(String member) {
    for ( String name : SKIPPED_MEMBERS ) {
      if ( member.contains("function " + name + "(") || member.contains("name: '" + name + "'") ) return true;
    }
    return false;
  }
}
