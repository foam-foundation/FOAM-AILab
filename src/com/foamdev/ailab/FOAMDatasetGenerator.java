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
 * with their heading and text (DocChunkParser); a .js file, a model or a
 * test, is already one chunk, written to build/chunks by tools/chunk.js; the
 * journals an app writes to configure FOAM (services, menus, rules,
 * cronjobs) give one chunk per record, and a tests.jrl is one chunk. Every
 * other file gives no chunks.
 */
public class FOAMDatasetGenerator extends AbstractDatasetGenerator {

  public FOAMDatasetGenerator() {}
  public FOAMDatasetGenerator(X x) { super(x); }

  @Override public foam.lang.ClassInfo getClassInfo()    { return foam.lang.ClassInfoImpl.forClass(getClass()); }
  public static foam.lang.ClassInfo    getOwnClassInfo() { return foam.lang.ClassInfoImpl.forClass(FOAMDatasetGenerator.class); }

  /** Determines the category from the file's path: its extension, or a journal's file name. */
  @Override
  public String categoryOf(String item) {
    String file = item.substring(item.lastIndexOf('/') + 1);
    if ( file.equals("tests.jrl") ) return "tests";
    if ( item.contains("/test/") || file.endsWith("Test.js") ) return "test";

    switch ( file ) {
      case "services.jrl": return "services";
      case "menus.jrl":    return "menus";
      case "rules.jrl":    return "rules";
      case "cronjobs.jrl": return "cronjobs";
    }

    int dot = file.lastIndexOf('.');
    switch ( dot < 0 ? "" : file.substring(dot) ) {
      case ".js":   return "js";
      case ".java": return "java";
      case ".jrl":  return "journal";
      case ".md":   return "markdown";
      default:      return "mixed";
    }
  }

  /**
   * A doc is cut into code with its text; a .js file from build/chunks, a
   * model or a test, is one chunk, and one read from the source gives none; a services, menus, rules or cronjobs
   * journal gives one chunk per record; a tests.jrl, whose records are one
   * line each, is one chunk. Other journals hold data, not patterns: they,
   * and every other file, give no chunks.
   */
  @Override
  public String[] chunk(String content, String item) {
    switch ( categoryOf(item) ) {
      case "markdown": return new DocChunkParser().parse(content);
      case "js":
      case "test":     return fromChunks_(item) ? new String[] { content } : new String[0];
      case "tests":    return new String[] { content };
      case "services":
      case "menus":
      case "rules":
      case "cronjobs": return records_(content);
      default:         return new String[0];
    }
  }

  /** Whether a .js file was written by tools/chunk.js; a model file read from the source is cut there, not here. */
  protected boolean fromChunks_(String item) {
    return item.endsWith(".js") && item.contains("build/chunks/");
  }

  /** A journal's records, p({...}), one per chunk; r({...}) removes a record, so it is left out. */
  protected String[] records_(String content) {
    List<String> records = new ArrayList<>();
    for ( String part : content.split("(?m)^(?=[pr]\\()") ) {
      if ( part.startsWith("p(") ) records.add(part.trim());
    }
    return records.toArray(new String[0]);
  }

  /**
   * The parts every system prompt is built from, by name. {n} is the number
   * of samples asked for per chunk.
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
    entry("test chunk", """
      You will receive one FOAM test: a model that extends foam.core.test.Test, which runs on the \
      server, or foam.core.test.JSTest, which runs in the browser. Its runTest method sets up \
      what it tests and checks each result with test(condition, message): the condition is \
      expected to be true, and the message says what was checked. A Test's runTest is \
      javaCode; a JSTest's is code. Write up to {n} instruction-answer pairs that teach how to \
      test this kind of code, each a short test with only what it needs.
      """),
    entry("tests chunk", """
      You will receive a tests.jrl journal: it registers tests so that they run, one record per \
      test. A record's class is the test model and its id the test's name, with a description of \
      what it tests; a test that runs only in the browser is registered with class \
      foam.core.test.JSTest and source, the test model. Write up to {n} instruction-answer pairs \
      that teach how to register a test.
      """),
    entry("services chunk", """
      You will receive one CSpec from a services.jrl journal. A CSpec registers a service in the \
      context under its name: serviceScript, in BeanShell, which reads like Java, builds it on \
      the server, often a DAO with foam.dao.EasyDAO.Builder, and stays Java in every sample; \
      serve makes it reachable from the client; authenticate requires a \
      logged-in user; client is the spec the browser uses to reach it. Write up to {n} \
      instruction-answer pairs that teach how to declare a service like this one.
      """),
    entry("menus chunk", """
      You will receive one menu from a menus.jrl journal. A foam.core.menu.Menu is an entry in the \
      app's menu: its id, label and parent, the menu it sits under, and its handler, what it \
      opens, such as a foam.core.menu.DAOMenu2 with a foam.comics.v2.DAOControllerConfig that \
      browses the DAO named by daoKey. Write up to {n} instruction-answer pairs that teach how to \
      add a menu like this one.
      """),
    entry("rules chunk", """
      You will receive one rule from a rules.jrl journal. A foam.core.ruler.Rule runs its action \
      when an object put to or removed from its DAO (daoKey) matches its predicate; operation says \
      which operations, after whether it runs before or after the change, and priority its order \
      among the rules on that DAO. Write up to {n} instruction-answer pairs that teach how to \
      declare a rule like this one.
      """),
    entry("cronjobs chunk", """
      You will receive one cron job from a cronjobs.jrl journal. A foam.core.cron.Cron is a script \
      that runs on the server on its schedule, a foam.core.cron.CronSchedule (-1 means every); its \
      code is BeanShell, which reads like Java. Write up to {n} instruction-answer pairs that \
      teach how to schedule a job like this one.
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
      """),

    // What every sample from a journal record looks like.
    entry("journal sample rules", """
      The samples teach developers who build apps with FOAM, not FOAM itself.

      Instruction: a task that asks for a journal record. It starts with "Write a FOAM journal \
      record" and names what it configures and the FOAM feature it uses, such as a CSpec that \
      serves a DAO with authentication. Never a question such as "What is..." or "How do...".

      Output: one or more records only, each p({...}) as in a .jrl file, with no prose and no \
      ``` fence.

      Names: what the record names is made up, in com.example or with a made-up service, menu or \
      rule id. Every foam.* class it uses keeps its real name: that is FOAM's API, which an app \
      uses by name.

      Input: always "".

      Return ONLY a JSON object, with no ``` fence around it and every string escaped as JSON requires:
      {"samples": [{"instruction": "...", "input": "", "output": "..."}]}
      """)
  );

  /** Each category's system prompt: the names of its parts, in order. */
  protected static final Map<String, List<String>> PROMPTS = Map.of(
    "markdown", List.of("intro", "doc chunk", "sample rules"),
    "js",       List.of("intro", "term: action", "term: rule action", "model chunk", "sample rules"),
    "test",     List.of("intro", "test chunk", "sample rules"),
    "tests",    List.of("intro", "tests chunk", "journal sample rules"),
    "services", List.of("intro", "services chunk", "journal sample rules"),
    "menus",    List.of("intro", "menus chunk", "journal sample rules"),
    "rules",    List.of("intro", "term: rule action", "rules chunk", "journal sample rules"),
    "cronjobs", List.of("intro", "cronjobs chunk", "journal sample rules")
  );

  /** The category's parts joined, with {n} filled in. */
  @Override
  public String buildSystemPrompt(String category) {
    List<String>  names  = PROMPTS.get(category);
    StringBuilder prompt = new StringBuilder();
    for ( String name : names ) prompt.append(PROMPT_PARTS.get(name)).append("\n");
    return prompt.toString().replace("{n}", String.valueOf(getSamplesPerChunk()));
  }
}
