# Lesson 4: Generate samples

The previous lesson ended with a dry run: every call a run would make, built and counted,
and none sent. In this lesson you make the calls for real, and store the
samples they return. But first you prepare what goes into them. The LLM writes
samples only as good as the chunks it gets, so most of this lesson is about
cutting FOAM's files into chunks that each teach something, and leaving out
the ones that don't.

**What you'll learn:**

- Why data preparation decides the quality of a dataset, and how to put what you know about your input into its structure rather than into the prompt
- Four ways to cut files into chunks: FOAM parser combinators for docs, FOAM itself for models and tests, records for journals, and leaving out what doesn't teach
- How to run a command such as `node` on the server as a `ShellJob`
- How to build a prompt for each kind of chunk from named parts, and correct the LLM's habits with rules that come from its samples
- How to make a real run, pause and resume it, and compare its cost with the previous lesson's estimate

**Before you start:**

- Finish [lesson 3](03-make-it-a-job.md).
- Install [Ollama](https://ollama.com), to run an LLM on your own machine. Section 1 sets it up.

**Starting point:** the `lesson-03` tag. **End state:** the `lesson-04` tag.

## 0. Getting ready

### Your starting point

This lesson starts where lesson 3 ended. Pick the way you're following the
series, as in [lesson 1](01-credentials-and-vault.md#your-starting-point):

1. **You forked the repository and continue your work in your fork** (the recommended way). Fetch the new tags from the original repository:

   ```bash
   git fetch original --tags
   ```

   If you haven't added `original` yet, see [Getting a new lesson](tips.md#getting-a-new-lesson).

2. **You cloned `foam-foundation/FOAM-AILab` directly and continue your work in that clone.** Fetch the new tags from `origin`:

   ```bash
   git fetch origin --tags
   ```

3. **You start clean from the finished lesson 3.** Clone your fork, fetch the tags from the original repository, and check out the `lesson-03` tag:

   ```bash
   git clone --recurse-submodules git@github.com:<your-account>/FOAM-AILab.git
   cd FOAM-AILab
   git remote add original git@github.com:foam-foundation/FOAM-AILab.git
   git fetch original --tags
   git checkout lesson-03
   git submodule update
   ```

`git tag` now lists `lesson-04`.

### Update FOAM

This lesson uses a newer FOAM than lesson 3. Update the `foam3` folder to the
version in the `lesson-04` tag:

```bash
git checkout lesson-04 -- foam3
git submodule update
```

Only `foam3` changes; your own files stay as they are. Then build:

```bash
./build.sh -Jdemo,vault -jc
```

### Get this lesson's files

This lesson adds a new step to getting ready. Some of its files are long, such
as the script that cuts models into chunks, and typing them out would teach
little: the lesson walks through the parts that matter instead. Take them from
the `lesson-04` tag, the same way you took `foam3`:

```bash
git checkout lesson-04 -- tools src/com/foamdev/ailab
```

TODO: check the paths against the lesson-04 tag when it's made.

## 1. A free LLM while you work

Getting the chunks and the prompt right takes many runs: change something,
run, read the samples, change again. With a paid API, each of those runs costs
money. So while you work on them, use a model that costs nothing: an LLM
running on your own machine, with [Ollama](https://ollama.com). It's slower,
and its samples are weaker than a large paid model's, but it shows clearly what
a chunk or a rule does to them. Later, you can replace it with a better model
for the final dataset, or stay with this one if learning is your main goal.

You need two models: the LLM that writes the samples, and one that makes the
**embeddings** needed for similarity search.

To set them up:

1. **Install Ollama.** Download it from [ollama.com](https://ollama.com/download), or on macOS run `brew install ollama`.
2. **Start it.** Run `ollama serve` in a terminal and leave it open. If you installed the Ollama app instead, opening the app does the same.
3. **Pull the two models.** In another terminal:

   ```bash
   ollama pull qwen2.5-coder:7b    # writes the samples: a 7-billion-parameter model trained on code
   ollama pull qwen3-embedding     # makes the embeddings
   ```

   Each is about 5 GB, so this takes a while. `ollama list` then shows both.

While Ollama runs, it serves the models at `http://localhost:11434`, and that's
where the app sends its calls. To check, type `http://localhost:11434` in your
browser's address bar: the page shows **Ollama is running**. If it doesn't, the app's calls fail too.

### Point the app at Ollama

The app reaches an LLM through the `llmService`, a service defined by a CSpec
in `journals/services.jrl`. You already [changed that CSpec](03-make-it-a-job.md#add-the-cost-tracker)
when you added the cost tracker to it. Now change it once more: its provider, the last service in the
chain, is still `ClaudeLLMService`, which sends the calls to Claude. Replace
it with `OllamaLLMService`, and set the model it uses:

```java
return new foam.core.ai.llm.LoggingLLMService.Builder(x)
  .setDelegate(new foam.core.ai.llm.CostTrackingLLMService.Builder(x)
    .setDelegate(new foam.core.ai.llm.PMLLMService.Builder(x)
      .setDelegate(new foam.core.ai.llm.provider.OllamaLLMService.Builder(x)
        .setDefaultModel("qwen2.5-coder:7b")
        .build())
      .build())
    .build())
  .build();
```

Nothing else changes: the logger and the cost tracker stay, and the dataset
generator doesn't know which provider answers. The cost tracker still counts
the tokens, so you see how big a run is, though a local model doesn't charge
for them. Build again, so the server picks up the change:

```bash
./build.sh -Jdemo,vault -jc
```

The embeddings need no change at all: FOAM's `embeddingService` uses Ollama
and `qwen3-embedding` by default.

## 2. Garbage in, garbage out

Previously, the chunking only had to be good enough to build the pipeline
around it: `.js` files were cut roughly, at each line where a model starts,
and everything else by size, at paragraph breaks, into chunks of up to 2,000
characters. That was enough to count the calls. It isn't enough to write
samples from.

You can see those chunks for yourself, with `crawl-small`, which crawls the
FOAM by Example docs:

1. Open **ML Lab → Scripts → crawl-small**, and edit it.
2. Add this line to its code, before `runScript("crawl-core");`, to turn the trace on:

   ```java
   boolean TRACE = true;
   ```

3. Save it, then run it.

It's still a dry run, so nothing is sent, but each call's prompt, with its
chunk, now shows in the terminal where the server runs. Many chunks
stop in the middle of a code example, and some are only a heading and half a
paragraph.

> 🐒 **Curious?** The same prompts are in the server's log file,
> `/opt/aILab/logs/logs`, one long line each, with their line breaks escaped
> as `\n`. This command takes the last `crawl-small` run's prompts from it and
> writes them to `trace.txt`, readable:
>
> ```bash
> awk '/Script,crawl-small/{n=NR} {a[NR]=$0} END{for(i=n;i<=NR;i++) print a[i]}' /opt/aILab/logs/logs \
>   | grep "LoggingLLMService,trace" \
>   | python3 -c 'import sys,json,re; [print(json.loads("\""+re.search(r"m:\"(.*)\"\}\)", l).group(1)+"\"")+"\n") for l in sys.stdin]' \
>   > trace.txt
> ```
>
> `awk` keeps the log from the last line that names the script, `grep` keeps
> the trace records, and `python3` turns each record's `\n` and `\"` back into
> line breaks and quotes.

When we sent chunks like these to a local LLM, with a general prompt, the
samples showed every kind of problem:

- Code in `input`, which should stay empty, often repeated in the output.
- Answers in prose instead of code.
- Generic questions that ignore the chunk, such as "How do you define a class in FOAM3?".
- Replies wrapped in a Markdown fence, and some that couldn't be read at all.

Some of that is the LLM's habits, and the prompt can correct them. But much
of it is what the LLM was given: a chunk cut in the middle of an example, or
one that held only a heading and half a paragraph. The LLM can't write a good
sample about a piece of code it only sees half of.

That's why data preparation is where most of the work on a dataset goes. The
model you train learns only from its samples, and each sample is only as good
as the chunk it was written from. A better LLM, or a longer prompt, can't fix a
chunk that's missing half its example. And a bad chunk costs more than it
seems: a call paid for, samples that teach something wrong, and time spent
later finding and removing them. Cutting the files well is done once, costs
nothing per call, and every sample after it is better for it.

## 3. Prepare the data

### Know your input

Our dataset will be small, a few thousand samples, not millions. In a small
dataset every sample counts: a weak one isn't drowned out by many good ones,
so it teaches the model its mistake. That makes how the files are cut matter
even more.

There are several common ways to cut text into chunks, from the simplest to
the most elaborate:

- **By size:** every so many characters or tokens, often with some overlap between chunks. Simple and fast, but blind: it cuts wherever the count runs out, in the middle of a sentence or an example.
- **At natural breaks:** at paragraphs, then sentences, when a piece is still too long. Better, and it's what the previous lesson did. But a paragraph break isn't always where the meaning ends.
- **By structure:** a library that knows a format, such as Markdown headings or a programming language's syntax, cuts at its sections or its functions. Chunking libraries, such as the text splitters in [LangChain](https://python.langchain.com/docs/concepts/text_splitters/), have splitters like these.
- **By meaning:** embeddings show where the topic changes, or an LLM is asked to cut the text into meaningful parts. The best chunks, at the cost of extra calls.

Which to use depends on the data and on what the chunks are for. Here we know
the data well: it's FOAM, and we know what its files hold. A doc is headings,
text and code examples; a model is one `foam.CLASS`; a journal is a list of
records. So we cut by structure, with a cutter made for each kind of file,
and each chunk is one natural unit:

| Files | Natural unit | How we cut it |
|---|---|---|
| Docs (`.md`) | a code example, with its heading and the text that explains it | FOAM parser combinators |
| Models and tests (`.js`) | one model | FOAM itself, in Node |
| Journals: services, menus, rules, cron jobs, tests | one record | a line that starts a record |
| Everything else | — | left out |

There is a second reason to cut this carefully. When the chunks are messy,
the prompt has to make up for it: "skip tables of contents", "ignore licence
text", "if the code is cut off, complete it". Our first attempt at this
pipeline had a prompt of 2,500 words, most of them rules like these. Put what
you know about the input into how it's cut, and those rules disappear: each
chunk is something worth a sample, and the prompt only has to say what to
write. A short prompt also costs less, since it's sent with every call, and
it's easier to review and refine: a rule that doesn't work is easy to find in
a few lines, and hard to find in 2,500 words.

### Docs: FOAM parser combinators

The first kind of file we cut is FOAM's documentation: its guides, its
tutorials and FOAM by Example. They hold much of what there is to know about
FOAM, explained and with working code, so they're worth the effort of very
good chunks.

They're Markdown files, and FOAM has a built-in Markdown chunker,
`MarkdownChunkParser`, in Java and in JavaScript. We could use it, but it's
made for knowledge base search, and its chunks would cause problems here:

- **A section without code still becomes a chunk,** with nothing to adapt an answer from.
- **A section with several examples becomes one chunk** that mixes them, or is cut by size when it's over 2,000 characters.
- **Markdown formatting is stripped from the whole section, code included:** underscores and asterisks are taken for italics, so code such as `p.cls_.name` can lose characters.

A FOAM doc can be read as a series of blocks, each starting on a new line: a
heading, a line of text, or a code example. What we want is one chunk per code
example: the section's heading, the text before the example, and the example.
For example, this section of
`foam3/doc/fbe/models.md` would make a good chunk:

````markdown
## Basic Class Definition

The simplest class has just a name. Use `create()` to instantiate.

<example id="basic-class">

```javascript
foam.CLASS({
  name: 'Point'
});

// Create an instance
var p = Point.create();
log('Created:', p.cls_.name);
```

</example>
````

A sample written from it gets its instruction from the heading and text, and
its answer from the code. A section without code, or the text after a
section's last example, gives no chunk.

Regular expressions are the next thing to try, looking for headings and code
fences. But a regex doesn't know where it is: a line starting with `#` inside a
code example is code, not a heading. To cut a doc well, the cutter has to
follow the doc's whole shape, and always know whether it's in a heading, in
text or in code.

FOAM has a library for exactly this: **FOAM parser combinators**, simple parsers
that you combine into larger, more complex ones. It comes in Java,
`foam.lib.parse`, and in JavaScript, `foam.parse`. FOAM uses it internally,
to parse its JSON, its query language
[AQL](https://github.com/foam-foundation/foam3/blob/development/doc/guides/AutoQueryParser.md),
and more. Cutting docs is a good chance to learn
it, since you can use it for any text whose shape you know. Compared with
regular expressions, FOAM parser combinators are:

- **More powerful:** they handle what a regex can't, such as nested and recursive structures, and text whose meaning depends on where it is.
- **Composable:** a complex parser is built from simple, reusable ones, the way a complex view is built from buttons and text fields.
- **Readable:** each part has a name and does one thing, so a parser reads like a description of the text, not like a cryptic pattern.
- **Object-oriented:** a grammar is a class, so it can be extended and specialized like any other.
- **Able to build values:** an action turns what was matched into data, such as a record or a list of chunks, rather than just saying it matched.

#### How a parse works

Parser combinators take a little time to master, but they're well worth the
effort. Besides the parsers themselves, three players do the work:

- **The stream, `StringPStream`:** it carries the payload, the text being parsed, through the parse. Every parser that matches returns a new stream, positioned after what it matched and carrying what it matched as its **value**.
- **The grammar:** a collection of named parsers, called symbols, with actions.
- **The actions:** after a symbol parses successfully, its action transforms the value it matched into something useful. A symbol that matches the digits `1`, `2` and `3`, for example, can turn them into the number 123.

They work together like this. The text to parse goes into a stream, and the
grammar starts with `START`, the symbol every grammar starts from. The stream
applies each named parser to itself. When the parser matches, the result is a
new stream, further along, carrying the value it matched, and the symbol's
action, if it has one, transforms that value. When it doesn't match, the
stream it started from is still there, unchanged, so another parser can be
tried from the same place. When `START` has matched, its value is the result
of the parse, built from the values of every symbol below it.

So the parse runs in two directions. It goes down: `START` tries its parsers,
and they try theirs, along the text. The values come back up: each action
builds its value from the values of the symbols it's made of. Here it is for a
small grammar that adds two numbers, such as `12+34`:

![The parse goes down from START to each digit; the values come back up: digits become numbers, and the numbers their sum](images/04-parse-flow-numbers.svg)

Parsers are very useful, and we recommend learning them in detail. Here we
focus only on what we need for a simple parser that takes the examples out of
our Markdown docs.

> 💡 **More on parsers:**
>
> - The [parser guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/foam_parsers_doc.md) lists the built-in parsers, and explains how a grammar works.
> - [The callback system](https://github.com/foam-foundation/foam3/blob/development/doc/guides/foam_parser_callback_system_explained.md) goes deeper into how a parser runs, and into actions.
> - TODO (Vesna: load the flows and check them before we recommend them): The app has both as interactive documents, flows, next to a third with examples: open **Admin → Data Management → Flow DAO** and search for `pars`. In **Examples Parsers**, you can run the parsers and change them in the page.

#### The combinators we use

FOAM's parsers come in two flavours, Java and JavaScript. Writing one in
JavaScript has its advantages, but our parser is
simple, and the dataset generator that calls it runs on the server, in Java,
so we use the Java version. We compose our grammar from just these nine built-in parsers:

| Parser | In Java | Matches | Example | The example matches |
|---|---|---|---|---|
| `literal` | `foam.lib.parse.Literal` | this exact text | `` literal('```') `` | a code fence |
| `anyChar` | `foam.lib.parse.AnyChar` | any one character | `anyChar()` | one character, such as `a` or `{` |
| `seq` | `foam.lib.parse.Seq` | sequence of parsers, each sub-parser has to match | `seq(literal('\n'), literal('#'))` | a line break, then `#` |
| `alt` | `foam.lib.parse.Alt` | the first of these that matches | `` alt(literal('#'), literal('```')) `` | a `#` or a fence |
| `repeat` | `foam.lib.parse.Repeat` | this parser, as many times as it matches | `repeat(literal('#'), null, 1)` | one `#` or more |
| `optional` | `foam.lib.parse.Optional` | this parser, or nothing | `optional(literal('<example>'))` | an `<example>` tag, or nothing |
| `not` | `foam.lib.parse.Not` | fails if this comes next; on its own it consumes nothing, and with a second parser, it then matches that | `not(literal('\n'), anyChar())` | any one character except a line break |
| `until` | `foam.lib.parse.Until` | everything up to and including this | `` until(literal('```')) `` | the code, up to its closing fence |
| `str` | `foam.lib.parse.Join` | a convenience: returns what its parser matched as one string | `str(repeat(anyChar()))` | `repeat` returns the characters it matched as an array, `['a', 'b', 'c']`; `str` combines them into one string, `'abc'` |

> 💡 **Tips:**
>
> - A grammar written in JavaScript can run in the browser and, in Node, on the server too. This way you can write a parser once, in JavaScript, and use it on both sides.
> - Parsers are a great fit for test-driven development: write the test first, a small input and the output you expect, then build the grammar until the test passes, one symbol at a time.

#### The doc grammar

With the parsers above, we build our own grammar: parsers of our own, made by
combining the built-in ones, each named after what it matches in a doc, such
as `heading`, `code` or `section`. In Java, `addSymbol` names a symbol, and
`g.sym("heading")` uses it from another one. So the
grammar reads like a description of the doc: a section is a heading, then its
examples.

Open [`src/com/foamdev/ailab/DocChunkParser.java`](https://github.com/foam-foundation/FOAM-AILab/blob/lesson-04/src/com/foamdev/ailab/DocChunkParser.java),
which you took from the tag. Its grammar reads top-down, like the doc it
describes:

```java
// A doc: whatever comes first, then its sections
g.addSymbol("START", new Seq(
  g.sym("preamble"),
  new Repeat(g.sym("section"))));

// Whatever comes before the first heading: the flow tag, the table of contents, ...
// Ignored: it gives no chunk.
g.addSymbol("preamble", new Repeat(g.sym("line")));

// .......... line, heading, text, term, code, exampleStartTag, fence, language,
// .......... exampleEndTag: the smaller symbols, in the file ..........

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

// .......... then the actions, in the file ..........
```

A doc is some lines before the first heading, then sections. A section is a
heading, its snippets, then whatever text is left. A snippet is some lines of
text, then a code block. The parse and its values run as in the numbers
example:

![The doc parse goes down from START to lines and code; the values come back up, each action building on the ones below](images/04-parse-flow.svg)

> 💡 **Note:** a symbol can be used before it's defined, and even inside
> itself. `START` uses `section` before `section` is added, for example. That's
> what lets a grammar describe nested text, such as a list inside a list.

<details>
<summary>🏋️ <b>Exercise, optional: write the parser yourself</b></summary>

You took the finished parser from the tag at the beginning of the lesson,
together with its test,
[`src/com/foamdev/ailab/test/DocChunkParserTest.js`](https://github.com/foam-foundation/FOAM-AILab/blob/lesson-04/src/com/foamdev/ailab/test/DocChunkParserTest.js).
The test gives the parser two short docs and expects their chunks. To
challenge yourself, write the grammar again. The template
[`src/com/foamdev/ailab/DocChunkParser.java.template`](https://github.com/foam-foundation/FOAM-AILab/blob/lesson-04/src/com/foamdev/ailab/DocChunkParser.java.template)
has the parser's structure, with every symbol and action named and
described, and a `TODO` where its code goes. Copy it over the parser:

```bash
cp src/com/foamdev/ailab/DocChunkParser.java.template src/com/foamdev/ailab/DocChunkParser.java
```

Then replace the `TODO`s, symbol by symbol, and run the test as you go, with
the debugger ready, so you can step through the parser when it doesn't pass:

```bash
./build.sh -W9090 --flags:ml -s -d server-tests:DocChunkParserTest
```

`-d` compiles with debug information and opens a debug port, 8000, and `-s`
makes the build wait there, so you can attach your IDE's debugger, as the
[Debugging guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/Debugging.md)
shows. The best place for breakpoints is in the actions.

> 💡 **Tip:** if the debugger shows no variable names, the class was compiled
> before you added `-d`, without debug information, and the build only
> recompiles what changed. Delete its compiled classes, and run the command
> again:
>
> ```bash
> rm build/classes/com/foamdev/ailab/DocChunkParser*.class
> ```

</details>

### Models and tests: let FOAM read FOAM

The next kind of file is the one a FOAM developer writes most: models. A model
describes a class by its properties, methods, actions, listeners and what it
depends on, and FOAM turns that one description into a working class, with
the machinery an app needs around it. Models are what the dataset most needs
to teach.

Previously, a regular expression cut each `.js` file where a definition, such
as `foam.CLASS(`, starts a line. Cutting a model out of its file is the easy
part. The hard part is deciding which models to keep, and we need that
control, because we're crawling foam3 itself. Much of it is FOAM's own
machinery, such as its class system and the code that turns models into Java:
code an app developer never writes, which would only mislead the LLM about how
to build an app with FOAM.

To decide, we need to know things about each model: its package, what it
extends, whether it's a test, a refinement of another class or an empty stub,
and whether the build includes it at all. We could find those out with more
regular expressions, one for each fact, or leave the decision to the LLM, with
rules in the prompt such as "skip FOAM's internals". Both get complicated
quickly, and both are guesses about something FOAM already knows exactly. It's
the same trap as with the docs: whatever the cutting doesn't know, the prompt
has to make up for, with rule after rule, until it's as long and as hard to
maintain as the 2,500-word prompt we started from.

A model is written in JavaScript, but it isn't tied to JavaScript: FOAM reads
the same definition to generate Java, to build views, to store objects in a
DAO. It's data about a class, and FOAM is built to do all sorts of things with
it. So we let FOAM read the models, and ask it what we need to know: FOAM
decides which models are kept, and the files give their text.

When FOAM loads a model file, each `foam.CLASS({ ... })`, `foam.ENUM`,
`foam.INTERFACE` or `foam.RELATIONSHIP` call registers its **spec**, the object
between the parentheses, and records the file it came from. Take the enum
`AlpacaSampleStatus`, as it's written in
`foam3/src/foam/core/ai/dataset/AlpacaSample.js`:

```js
foam.ENUM({
  package: 'foam.core.ai.dataset',
  name: 'AlpacaSampleStatus',

  values: [
    { name: 'NEW',       label: 'New'       },
    { name: 'CREATED',   label: 'Created'   },
    { name: 'DIRTY',     label: 'Dirty'     },
    { name: 'DISCARDED', label: 'Discarded' }
  ]
});
```

After loading, FOAM holds its spec, the same object with a few keys added:

```js
{
  package: 'foam.core.ai.dataset',
  name:    'AlpacaSampleStatus',
  values:  [ { name: 'NEW', label: 'New' }, ... ],
  // added by foam.ENUM:
  class:   'foam.lang.EnumModel',
  id:      'foam.core.ai.dataset.AlpacaSampleStatus',
  source:  '.../foam3/src/foam/core/ai/dataset/AlpacaSample.js',
  order:   2651,
  flags:   [ 'js', 'java' ]
}
```

Everything we need to decide is there: what the model is, which file it's in,
and which build flags it was loaded under.

The idea for how to load them came from FOAM's own build. `build.sh` runs a
Node application, `foam3/tools/build.js`, and it loads FOAM into Node to read
every model listed in the POMs, then generates the Java and the JavaScript from
them. FOAM has very few outside dependencies, and since the build needs Node,
everyone who builds FOAM already has it. So we did the same: no new tools to
install, nothing new to invent, just FOAM loading FOAM, the way its own build
does.

We wrote a Node script that does this,
[`tools/chunk.js`](https://github.com/foam-foundation/FOAM-AILab/blob/lesson-04/tools/chunk.js). You took it from the tag at the
beginning of the lesson, so open it, and let's look at the parts worth
knowing. It loads FOAM with four lines:

```js
// ROOT is the app's folder
require(path.join(ROOT, 'foam3/src/foam_node.js'));   // the global foam, set up for Node
foam.flags.test    = true;                             // tests load only under the test flag
foam.setFlags.test = true;
require(path.join(ROOT, 'pom.js'));                    // the app's POM, as a build loads it
```

Which files load depends on the build flags, the same as in a build:

- **`js` and `java`** are on by default in Node (`foam_node.js` sets them), so every model meant for JavaScript, Java or both is loaded.
- **`ml`** is turned on by the app's own POM, with `setFlags: { ml: true }`, which you [added at the start of the series](00-setup.md#5-the-proper-way-setflags-in-the-apps-pom). It's on in every build of this app, so the dataset and training models are loaded too.
- **`test`** is off in a normal build, so `chunk.js` turns it on itself, before loading the POM. Tests are models too, and worth chunking: they show how code is used. We first tried finding them by folder, any file in a `test` folder, but most of them weren't loaded at all, since a POM lists its tests only under the `test` flag. With the flag on, the build's own tests load, and about 170 of them fit in a chunk, most with `runTest` in Java.

The app's POM lists foam3's POM first, then every model file of foam3 and the
app. Loading them all takes under a second, for about 3,700 models.

> 💡 **Curious?** Each spec is registered in `foam.UNUSED`, under the model's
> id, with a factory that creates the class the first time it's needed; once
> it's created, the spec moves to `foam.USED`. Relationships are created right
> away, and their specs go to a list of their own, `foam.__RELATIONSHIPS__`.
> `chunk.js` reads all three. For more on models, classes and relationships, the basics
> of FOAM, see the [FOAM tutorial](https://github.com/foam-foundation/foam3/blob/development/doc/tutorials/foam-tutorial.md),
> the one recommended before this series, where you built FOAM-Recipes.

With every spec loaded, `chunk.js`'s `main` goes through them, and turns each
model worth keeping into a chunk:

```js
for ( const { type, spec } of loadModels_() ) {

  // Skips the model unless its file is inside one of the given folders.
  if ( ! dirs.some(d => spec.source.startsWith(d)) ) continue;

  models++;
  // Filters out models that don't qualify for the dataset, grouping them by reason.
  const reason = skipReason_(type, spec);
  if ( reason ) {
    skipped[reason] = (skipped[reason] || 0) + 1;
    continue;
  }

  // The whole model is one chunk, its text as written; a model FOAM generated
  // has no text of its own, and a model over max characters is left out.
  const chunk = chunkOf_(type, spec);
  if ( ! chunk ) {
    skipped['generated'] = (skipped['generated'] || 0) + 1;
    continue;
  }
  if ( type !== 'RELATIONSHIP' && chunk.payload.length > max ) {
    skipped['over --max'] = (skipped['over --max'] || 0) + 1;
    continue;
  }
  chunks.push(chunk);
}
```

![Model files are loaded by FOAM in Node, as a build loads them; each spec is filtered, and the kept models' own text is written to build/chunks](images/04-chunk-models.svg)

That's the heart of `main`, and the code and its comments say what each step
does. The one part worth a closer look is how a kept model becomes its chunk.
The spec decided that the model is kept; the chunk is the model's own text,
cut from its file, exactly as it was written, comments and all. `chunkOf_` finds it by reading the file from the line where
the definition starts, `foam.CLASS(` or `foam.ENUM(`, to the parenthesis that
closes the call. A model FOAM generated itself, such as the client class it
makes for an interface, has no text of its own, so it gives no chunk.

`chunk.js` leaves out what would only confuse a model learning to use
FOAM:

- **FOAM's internals:** packages such as `foam.lang` and `foam.parse`, refinements, and models that extend `foam.lang` classes.
- **Stubs:** a model with no properties, methods or anything else, only a header and documentation. 
- **Generated models:** classes FOAM makes itself, such as the client and proxy classes of an interface, or the junction class of a relationship.
- **Models over `--max` characters,** 4,000 by default. A chunk is always one model, whole, so it shows how its properties, methods and actions work together; a bigger model is left out rather than cut. Cut-off pieces confuse the LLM: we tried one chunk per property or method, and it started making up tasks. 

Try it on the dataset models:

```bash
node tools/chunk.js foam3/src/foam/core/ai/dataset
```

It prints each chunk, then a summary: how many models, how many chunks, and
why the others were skipped. With `--write`, it writes each chunk to its own
file under `build/chunks` instead, named after its model, such as
`build/chunks/foam/core/ai/dataset/AlpacaSampleStatus.js`: generated files,
where a build puts what it generates.

> 💡 **Note:** `build/chunks` is cleaned like the rest of `build/`. A build with
> `-c`, such as `./build.sh -Jdemo,vault -jc`, empties `build/`, chunks
> included, so write them again after it. The `chunk-models` job, next, does
> that for you.

TODO screenshot: `build/chunks` in a file tree.

### Run it as a job: `ShellJob`

`chunk.js` runs in Node, and the generator reads its chunks on the server. To
write them again after a build without leaving the app, the `chunk-models`
script runs `chunk.js` as a job:

```java
import foam.core.job.ShellJob;
import foam.dao.DAO;

// A ShellJob runs a shell command on the server and shows its output in the job's Output.
ShellJob job = new ShellJob(x);
job.setTitle(currentScript.getId());
job.setScript("node tools/chunk.js foam3/src --write");
((DAO) x.get("jobDAO")).put(job);
```

A `ShellJob` runs any command on the server, in a subprocess, and adds each
line it prints to the job's Output. The generator's job is a `BatchJob`, with
items and checkpoints; this one only runs a command. Run **chunk-models** from
**ML Lab → Scripts**, and open it in **ML Lab → Jobs**: its Output ends with the
summary, such as `3762 models, 2286 chunks written to build/chunks`.

- **The server runs `node`,** with its own PATH. If it can't find it, the Output says so, and the job fails.
- **Submitting a `ShellJob` needs its own permission,** `job.create.foam.core.job.ShellJob`, since it runs whatever command it's given. The admin user has it.

More on `ShellJob` and the other kinds of job is in the
[Jobs guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/Jobs.md).

### Journals: one record each

Journals are where an app configures FOAM, and four of them hold patterns
worth learning:

- **`services.jrl`:** CSpecs, the services and DAOs an app serves, like the [`llmService`](#point-the-app-at-ollama) you changed above. Their `serviceScript` is also where most of an app's Java meets FOAM, building DAOs with `EasyDAO.Builder`.
- **`menus.jrl`:** the app's menus.
- **`rules.jrl`:** rules, which run when a DAO changes.
- **`cronjobs.jrl`:** scripts that run on a schedule.

Each record is one `p({ ... })`, and each starts a line, so here a regular
expression is enough: the generator splits the file at each line that starts
with `p(` and makes each record a chunk. `tests.jrl` is the exception: its
records are one line each, so the whole file is one chunk.

Other journals hold data, such as permissions, groups and users. They show
what one system holds, not how to build one, so they give no chunks.

### What we leave out, and why

The generator now gives no chunks for:

- **`.java` files:** most of foam3's handwritten Java is FOAM's own machinery, parsers and indexes. The Java an app developer writes with FOAM's API is in models' `javaCode` and in CSpecs' `serviceScript`, and those chunks already have it.
- **Flows:** they're written in the browser, in Reflow, not as code.
- **Other journals, and anything else.**
- **Models over `--max`.**

Size is a filter here, not a knife: a model that doesn't fit is left out
rather than cut. That's a choice between three things: how long each prompt
is, how good the samples are, and what a run costs. At 4,000 characters, 80%
of foam3's models fit, but only 36% of its model source, since the big models
hold most of it. A bigger `--max` keeps more, at the cost of longer prompts:
worth it, if each big model gives more samples, one pattern each.

## 4. A prompt for each kind of chunk

Each kind of chunk needs its own instructions: what the LLM receives, and what
to write from it. Open
[`src/com/foamdev/ailab/FOAMDatasetGenerator.java`](https://github.com/foam-foundation/FOAM-AILab/blob/lesson-04/src/com/foamdev/ailab/FOAMDatasetGenerator.java):
it builds each system prompt from named parts:

```java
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
```

The parts themselves are in `PROMPT_PARTS`, by name. There are three kinds:

- **What the chunk is,** one per category. For a model: "You will receive one whole FOAM model, or a relationship between two models..." For a CSpec: what `serviceScript`, `serve` and `authenticate` mean.
- **FOAM terms** the LLM gets wrong. FOAM uses "action" for two things: a button on a model, and what a rule does when it fires. The LLM mixed them up, so the prompt says what each one is, and that a rule's action always runs on the server, in Java.
- **The sample rules:** what every sample looks like, mostly to correct the LLM's habits.

Each rule came from a sample. One instruction read "Create a Java class
representing a Person", with a `foam.CLASS` as its answer: a FOAM model is
neither a Java nor a JavaScript class. Now every instruction starts with
"Write a FOAM model". Another sample wrote a rule action in JavaScript, which
can't run; now the prompt says a rule action is always Java. A third invented
`foam.core.lookup`, a function FOAM doesn't have; now the prompt says never to
invent API, and to return no samples when a chunk shows no pattern.

To see what the LLM gets, turn the trace on, as in section 2: each call's
prompt, with its chunk, shows in the server's terminal, and with a real run,
the LLM's reply too.

## 5. Generate for real

`generate-local` is a run sized for a local LLM: FOAM by Example, at most 3
chunks per doc, and the dataset models, tests and journals, about 46 calls:

```java
String[] SOURCE_PATHS = new String[] {
  "foam3/doc/fbe",                          // FOAM by Example: docs
  "build/chunks/foam/core/ai/dataset",      // the dataset models and tests, cut by chunk-models
  "foam3/src/foam/core/ai/dataset"          // their journals: services, menus, rules
};
boolean DRY_RUN = false;
int SAMPLES_PER_CHUNK = 2;
int MAX_CHUNKS_PER_FILE = 3;

runScript("crawl-core");
```

`DRY_RUN` is off, so the calls are made. Run **chunk-models** first, then
**generate-local**, and watch the job in ML Lab → Jobs. The samples appear in
ML Lab → Dataset as they're stored.

TODO screenshot: ML Lab → Dataset with samples.

TODO: the run's numbers (time per call, samples stored, a good and a weak sample).

TODO: check that the new samples show Created, not New: each got an embedding.

### A paid API instead

With your [OpenAI key](01-credentials-and-vault.md), the same run can go
to `gpt-4o-mini` instead. TODO: how to switch `llmService` from
`OllamaLLMService` to `OpenAILLMService`, and the real cost of the run against
the previous lesson's estimate.

## 6. A run you can pause

TODO, needs code first: `crawl-core` sets no run key yet, so a `BatchJob` has
no checkpoints. Add `RUN_KEY`, then show: Suspend in ML Lab → Jobs; resubmit
with the same run key, and the done items are skipped; a restart, after which
`jobDAO` is empty but `batchRecordDAO` still has the checkpoints.

## 7. The problem for the next lesson

The samples are stored, but they're not all good. Some are exactly what we
want; some are weak, generic or wrong; some say the same thing twice. A
dataset is only as good as its worst samples, so before any of them is used
for training, they have to be reviewed and cleaned.

## 8. Checkpoint

- `build/chunks` holds the chunks of foam3's models and tests.
- **chunk-models** completes in ML Lab → Jobs, with the summary in its Output.
- **generate-local** completes, and ML Lab → Dataset has its samples.

## 9. Troubleshooting

- **Every call fails, or the run stores no samples.** Ollama isn't running. Type `http://localhost:11434` in your browser's address bar: the page should show **Ollama is running**. If not, start it with `ollama serve`, or open the Ollama app.
- **A call fails with "model not found".** The model wasn't pulled. Run `ollama list`, and pull what's missing: `ollama pull qwen2.5-coder:7b`.
- **`chunk-models` fails with `node: not found`.** The server can't find Node. Install it, or start the server from a shell where `node` is on the PATH.
- **The run makes no calls, and its Output says no LLM usage was recorded.** It found no files: `build/chunks` is empty after a build. Run **chunk-models** first.
- **"You do not have permission to submit foam.core.job.ShellJob".** Run the script as admin, or grant `job.create.foam.core.job.ShellJob` to your group.

## Next

[Lesson 5: Review and clean](README.md#roadmap): review the samples, remove
duplicates and filter out bad ones, then export the dataset for training.
