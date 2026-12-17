# Lesson 3: Make it a job, and know the cost

Lesson 2 ended with a list of about 4,000 files. Each of them will soon be
sent to an LLM, piece by piece, and with a paid API every call costs money.
In this lesson you turn the files into the calls a real run would make, run
them as a background job, and find out what they would cost, all without
calling the LLM once.

**What you'll learn:**

- How the dataset generator turns a file into LLM calls, and how to write the app's own dataset generator as a handwritten Java class with a client companion
- What a job is in FOAM: how it is submitted, run in the background, and watched while it works
- How `BatchJob` drives any `Batchable`, such as the dataset generator, one item at a time
- How the `llmService` is built from decorators, and how the app adds a cost tracker that records each call in a DAO
- How a dry run estimates what a run will cost before anything is spent

**Before you start:**

- Finish [lesson 2](02-crawl-the-sources.md).
- Clone [FOAM-Recipes](https://github.com/foam-foundation/FOAM-Recipes) next to your FOAM-AILab clone, for example to `~/github/FOAM-Recipes`. You'll crawl it in section 7. If you did the FOAM tutorial, you may have it already.

**Starting point:** the `lesson-02` tag. **End state:** the `lesson-03` tag.

## 0. Getting ready

### Your starting point

This lesson starts where lesson 2 ended. Pick the way you're following the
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

3. **You start clean from the finished lesson 2.** Clone your fork, fetch the tags from the original repository, and check out the `lesson-02` tag:

   ```bash
   git clone --recurse-submodules git@github.com:<your-account>/FOAM-AILab.git
   cd FOAM-AILab
   git remote add original git@github.com:foam-foundation/FOAM-AILab.git
   git fetch original --tags
   git checkout lesson-02
   git submodule update
   ```

`git tag` now lists `lesson-03`.

### Update FOAM

This lesson uses a newer FOAM than lesson 2: it brings dry runs and cost
tracking to FOAM's LLM services. Update the `foam3` folder to the version in
the `lesson-03` tag:

```bash
git checkout lesson-03 -- foam3
git submodule update
```

Only `foam3` changes; your own files stay as they are. Then build:

```bash
./build.sh -Jdemo,vault -jc
```

## 1. From code to training samples

### The samples we want

The dataset is a list of **training samples**. There are several formats for
them; for this series we chose Alpaca, which you saw in
[lesson 0](00-setup.md#1-where-were-going): an instruction, an optional input,
and the output the model should learn to give. Lesson 0's sample was about
the capital of France. Ours are about FOAM.

Writing them by hand would take far too long: depending on the size of the
model, training needs thousands of samples. So they have to be generated, and
there is more than one way to do it. You could, for example, go through a
project's git history, and turn each commit's description into an instruction
and its code changes into the output. We chose another way: crawl the code,
send it to an LLM one piece at a time, and let the LLM work out what each
piece is about and write samples from it.

To build the samples, we start from the end: the code we already have. The
LLM works out a question it answers, the instruction, and writes the answer,
the output, from that code. The output isn't a copy of the piece: the LLM
shortens it, or adapts it to the instruction, so that it teaches one pattern
in general rather than repeats one file. Once the model is trained, the
direction changes: the model gets the instruction, and an input when there is
one, and writes the output itself, from what it learned in training.

Take this enum, from FOAM-Recipes, the app you built in the [FOAM tutorial](https://github.com/foam-foundation/foam3/blob/development/doc/tutorials/foam-tutorial.md):

```js
foam.ENUM({
  package: 'com.foamdev.cook',
  name: 'IngredientCategory',
  values: [
    { name: 'FISH' },
    { name: 'CHICKEN' },
    ...
    { name: 'EGGS' }
  ]
})
```

The LLM reads it, works out what it is about, a FOAM enum and how its values
are declared, and writes samples such as these. Note that the outputs aren't
the enum as it is: the first keeps only three values, and the second adds
one:

```json
{
  "instruction": "Declare a FOAM enum for the categories of an ingredient, such as fish, dairy and eggs.",
  "input": "",
  "output": "foam.ENUM({\n  package: 'com.foamdev.cook',\n  name: 'IngredientCategory',\n  values: [\n    { name: 'FISH' },\n    { name: 'DAIRY' },\n    { name: 'EGGS' }\n  ]\n})"
}
```

```json
{
  "instruction": "Add a VEGETABLE category to this enum.",
  "input": "foam.ENUM({ package: 'com.foamdev.cook', name: 'IngredientCategory', values: [ { name: 'FISH' }, { name: 'EGGS' } ] })",
  "output": "foam.ENUM({ package: 'com.foamdev.cook', name: 'IngredientCategory', values: [ { name: 'FISH' }, { name: 'EGGS' }, { name: 'VEGETABLE' } ] })"
}
```

The first has no input: the instruction says it all. The second gives the
model code to work on, in `input`. A model trained on many samples like these
learns how FOAM code is written, and what a developer asks for when they
write it.

The LLM can do this only because it's told to. Each piece of code goes out
with instructions, the **prompt**, that ask for exactly this: a few samples,
as JSON, that teach the FOAM patterns the piece shows. The prompt decides
what the samples are like, so the better the prompt, the better the samples,
and the better the trained model. You'll write a first, simple version of it
in section 2, and improve it in lesson 4, once you can see the samples it
produces.

### The problem: what will it cost?

One piece of code, one call to the LLM, a few samples back. That's simple
enough for a single enum. But at the end of lesson 2, `crawl-foam3` found
about 4,000 files. Many of them hold more than one piece, and much more
complex code than an enum: models with dozens of properties, methods and
actions, DAO decorators, services, and long guides. In the next lesson the
app sends all of them to an LLM.

Which LLM matters. The series shows every step with a local model too, run
with Ollama on your own machine at no cost. But the better the model that
writes the samples, the better the samples, and the best models are paid
ones, where every call costs money. So before sending thousands of calls, two
questions need an answer:

- **How many calls will the run make?** A file isn't sent whole. It's cut into pieces, and each piece is one call.
- **Roughly what will those calls cost?** With a paid API, the price depends on the number of tokens sent and received.

You want both answers before you spend anything. Otherwise you find out the
cost of a run only when the provider's bill arrives, and it may well
surprise you.

There is a second problem. `crawl-core` runs as a script: it works through the
list in one go and prints at the end. That was fine for counting files. For
thousands of LLM calls it isn't: the script blocks until it's done, you can't
see how far it got, and a restart loses everything.

This lesson solves both. We move the work into a **job**, which runs in the
background and shows its progress. And we set the job up to run in **dry-run**
mode: it builds every call a real run would make, but sends none of them, and
when it's done, it tells us what they would cost. In the next lesson, we
switch the dry run off, and the same job makes the calls for real.

## 2. From files to LLM calls: the dataset generator

### What happens to each item

Remember that in lesson 2, the crawler gave us a list of **items**. In our app, an item is
a file: the path of one FOAM source file, from foam3, and later from
FOAM-Recipes. For each of those items, the dataset is built in a few steps:

1. **Chunk:** cut the item's text into meaningful pieces. We try to cut out self-contained pieces, such as one model, and fall back on cutting by size only when nothing better fits.
2. **Prompt:** wrap each piece in instructions, the prompt, that ask for training samples.
3. **Call:** send the prompt to the LLM.
4. **Store:** keep the samples the LLM writes back.

foam3 has all of this in one class,
[`AbstractDatasetGenerator`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/dataset/AbstractDatasetGenerator.js),
in `foam3/src/foam/core/ai/dataset/AbstractDatasetGenerator.js`.

It isn't tied to files. Its `crawler` is any `DataCrawler`, the interface you
met in [lesson 2](02-crawl-the-sources.md#2-crawlers-in-foam): `collect`
returns the list of items, and `fetch` returns one item's text. The dataset generator
only ever sees those two things, an item's id and its text. With a
`FileCrawler`, as here, an item is a file path; with another crawler, it
could be a web page, or a row in a DAO, and the dataset generator would work the same
way.

The dataset generator calls the crawler, then works through the items and does steps
1 to 4 for each. It is abstract: it leaves three methods to the app, because
only the app knows what its items are and what it wants to learn from them:

- **`chunk()`:** how to cut one item's text into pieces.
- **`categoryOf()`:** a category for each item, such as `js` or `markdown`, which goes into the prompt.
- **`buildSystemPrompt()`:** the instructions sent with every call.

In the application we are developing, the data source is FOAM code on your
hard drive, so our items are files. Next, we write our own versions of these
three methods for those files.

### Why cut files into chunks?

A training sample teaches one thing at a time, and an LLM call has a size
limit. A whole file is often too long, and mixes many ideas. So each file is
cut into chunks, and each chunk becomes one call.

Where to cut depends on what kind of content is in the file. So the
dataset generator sorts each file into a **category** first, and the category also
goes into the prompt, so the LLM knows what it's looking at. We distinguish
these:

- **`test`:** any file in a `test` folder. Tests show how code is used, which makes good samples of their own, so they get a category whatever their file type.
- **`flow`:** a `flows.jrl` file. It holds flows, documents the app shows as pages, like the welcome page from lesson 0, stored as journal entries.
- **`js`:** FOAM models, written in JavaScript. One model, one `foam.CLASS`, is a natural unit: it's one idea, with its properties and methods together.
- **`java`:** handwritten Java, such as `FileCrawler.java` from lesson 2.
- **`jrl`:** journals, such as CSpecs, menus and scripts.
- **`markdown`:** guides and documentation.
- **`mixed`:** anything else.

The focus of this lesson is to set up the job and its dry run, so for now we
refine the chunking for one file type only, JavaScript: a `.js` file is cut
into one chunk per model. Every other category gets the fallback: it's cut at
paragraph breaks, into chunks of up to `maxChunkSize` characters, 2,000 by
default. We'll refine the others as we go.

### The app's own dataset generator

Now let's start our own dataset generator, `FOAMDatasetGenerator`. It's the
first class we write for the app.

Similar to `FileCrawler` in lesson 2, our dataset generator is a handwritten Java
class that extends a modelled base: `FileCrawler` extends
`AbstractFileCrawler`, and `FOAMDatasetGenerator` extends
`AbstractDatasetGenerator`. The base holds every setting, such as
`maxChunkSize` and `samplesPerChunk`, and our class adds only server logic.
For that case, lesson 2 recommended a plain Java class [in a handwritten
`.java` file](02-crawl-the-sources.md#in-a-handwritten-java-file), rather
than Java [embedded in the model](02-crawl-the-sources.md#embedded-in-the-model).
Your IDE then treats it as any Java file, with completion and compile errors
as you type.

Create the file `src/com/foamdev/ailab/FOAMDatasetGenerator.java` in your
clone, next to `AILab.js`, with this content:

```java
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
```

The class implements the three methods that `AbstractDatasetGenerator`
calls and leaves to the app, plus a few helpers.

As you may recall from lesson 2, a handwritten class that travels between the
server and the browser needs a few extra lines, which you'll find at the top
of the class. Lesson 2 listed them in [What a handwritten class needs to cross
the network](02-crawl-the-sources.md#what-a-handwritten-class-needs-to-cross-the-network):

- **Two constructors:** the no-argument one, so FOAM can create the dataset generator from JSON, and the one that takes the context.
- **Two `ClassInfo` methods,** so the dataset generator's JSON names `FOAMDatasetGenerator`, and FOAM can create one from it.

A word on the prompt in `buildSystemPrompt`. The prompt matters more than
anything else for getting good samples, and it gets our full attention in
the next lesson. This lesson is about wiring the pieces together: the
dataset generator, the job and the cost estimate. So we start with a deliberately
simple prompt, good enough to count what a run would cost, and improve it in
lesson 4, once we can see the samples it produces.

### Its client companion

Even though the dataset generator is server logic, we'll need to reference it from
the browser too. A handwritten `.java` file gives the browser nothing, so,
just as with `FileCrawler`, the class needs a **client companion**: a model
with the same name and no code.
Create `src/com/foamdev/ailab/FOAMDatasetGenerator.js`:

```js
/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.foamdev.ailab',
  name: 'FOAMDatasetGenerator',
  extends: 'foam.core.ai.dataset.AbstractDatasetGenerator',

  documentation: `
    Client-side companion for the handwritten FOAMDatasetGenerator.java, so
    the browser knows the class when a job with this generator reaches it
    from jobDAO.
  `
});
```

### Tell the build

Open `src/com/foamdev/ailab/pom.js` and add the two files:

```js
files: [
  { name: 'AILab',                  flags: 'js|java' },
  { name: 'FOAMDatasetGenerator',   flags: 'js' }
],
javaFiles: [
  { name: 'FOAMDatasetGenerator' }
]
```

## 3. Jobs in FOAM

### What a job is for

Some work takes longer than a request should: an import, a report, or
thousands of LLM calls. A **job** is FOAM's way to run such work on the server,
in the background, while the caller goes on with something else and checks
on it from time to time.

### The `Job` model

foam3's core implementation of jobs is in the `foam3/src/foam/core/job`
folder. At its heart is the `Job` model, in
`foam3/src/foam/core/job/Job.js`. Simplified, it looks like this:

```js
foam.CLASS({
  package: 'foam.core.job',
  name: 'Job',
  abstract: true,
  implements: [ 'foam.lang.ContextAgent' ], // execute(x): the work itself

  properties: [
    { class: 'String', name: 'id' },
    { class: 'Enum',   of: 'foam.core.job.JobStatus', name: 'status' }, // SCHEDULED, RUNNING, COMPLETED, FAILED, ...
    { class: 'Int',    name: 'progress' },  // 0 to 100, or -1 while unknown
    { class: 'String', name: 'statusMsg' }, // what it's doing now
    { class: 'String', name: 'output' }     // what it wants to tell you when it's done
  ]

  // methods: reportProgress(x, statusMsg, progress) updates progress and
  // statusMsg, and saves them; out(msg) adds a line to output.
});
```

`Job` is abstract: it holds the status, and leaves the work to a subclass,
which implements `execute(x)`.

### `jobDAO`, where jobs live

While the app runs, jobs live in a DAO, `jobDAO`. foam3 defines it with a
CSpec in `foam3/src/foam/core/job/services.jrl`; this is foam3's default, and
an app could override it like any CSpec, as you'll do with another service in
section 5. Shortened:

```js
p({
  "class": "foam.core.boot.CSpec",
  "name": "jobDAO",
  "serve": true,
  "serviceScript": """
    return new foam.dao.EasyDAO.Builder(x)
      .setRuler(true)
      .setGuid(true)
      .setJournalType(foam.dao.JournalType.NO_JOURNAL)
      .setOf(foam.core.job.Job.getOwnClassInfo())
      .build();
  """,
  ...
})
```

How it works:

- **You submit a job by putting it into `jobDAO`.** That's an ordinary `put`, as with any DAO. `setGuid(true)` gives the job an id, and the `put` returns at once; the work hasn't started yet.
- **foam3 starts each new job for you.** A **rule** on `jobDAO`, FOAM's way to run code when a DAO changes, here when a new job is added, hands the job to the server's thread pool, which runs `execute`. That's what `setRuler(true)` turns on. Many jobs can be submitted at once, and the pool runs them as it has threads free. Rules get a lesson of their own in lesson 5, where we write one.
- **The job reports as it goes, through `jobDAO`,** so anyone looking at the job sees how far it is. `reportProgress` updates the stored job the FOAM way, explained in the note below.
- **Its status tells you where it is:** `SCHEDULED` when submitted, `RUNNING`, then `COMPLETED`, or `FAILED` with the error.
- **`"serve": true`** makes the server offer `jobDAO` to the browser, as in lesson 1, so a screen in the app can show the jobs.

> [!IMPORTANT]
> **To change a stored object: find, copy, change, put.** A DAO keeps its
> own copy of each object it stores, and FOAM never changes a stored object
> in place. In Java, the object `find` returns is even frozen: calling a
> setter on it fails. So to update one:
>
> 1. **Find** the current version by its id. That way you pick up any change someone else made in the meantime.
> 2. **Copy** it with `fclone()`.
> 3. **Change** the copy.
> 4. **Put** the copy back into the DAO.
>
> `reportProgress` works this way: it finds the job in `jobDAO`, takes its
> current status from there, for example a request from the browser to
> suspend it, sets the progress and status message, and puts the job back.
> It's an easy step to forget, and the error it causes is often far from the
> line that caused it. See also [Changing a stored object](tips.md#changing-a-stored-object)
> on the Tips page.

> [!IMPORTANT]
> **`jobDAO` lives in memory only:** that's `NO_JOURNAL` in its CSpec. A job
> is a request being worked on, not a record: it doesn't survive a restart,
> and finished jobs are removed after a day. Anything worth keeping, such as the samples in lesson 4, the job
> writes to a DAO that does persist.

### `BatchJob`: large work in batches

A plain job is all or nothing. If a job that makes thousands of LLM calls
fails at call 2,000, or the server stops, the work done so far is lost, and
the next run starts again from the first call, paying again for every call
it already made.

So large work is better split into **batches**: small units, each done on its
own. When something fails, only that batch has to be repeated, not the whole
run. And because the job knows which batches are done, it can be suspended
gracefully, between two batches, and continue later from where it stopped.

foam3 has a job for exactly that, `BatchJob`, in
`foam3/src/foam/core/job/BatchJob.js`. It doesn't know what the batches are.
It drives a **delegate** that implements the `Batchable` interface, in
`foam3/src/foam/core/job/Batchable.js`:

- **`collectBatches()`:** return the list of batches, each given by an id, its `item`.
- **`processBatch(item)`:** do the work for one batch.
- **`completeBatches(job)`:** called once, after the last batch, for work on the whole run, such as a summary in the job's output.

What a batch is depends on the delegate. For our dataset generator, a batch is one
file, and its `item` is the file's path.

`BatchJob` calls `collectBatches` once, then `processBatch` for each batch,
and reports its progress after each one: the job's status message names the
batch, such as `foam3/doc/fbe/u3.md (11 / 11)`. An error in one batch is
written to the job's output, and the job goes on with the next. At the end it
calls `completeBatches`.

`AbstractDatasetGenerator` is a `Batchable`:

- **`collectBatches`** asks the crawler for the files.
- **`processBatch`** cuts one file into chunks, and makes one LLM call per chunk.
- **`completeBatches`** writes the run's LLM usage to the job's output.

So the job is
a `BatchJob` with the dataset generator as its delegate, and the crawler inside the
dataset generator:

```
BatchJob
  └─ delegate: FOAMDatasetGenerator
       └─ crawler: FileCrawler
```

The checkpoints and suspending that make
batches worth it come with a **run key**: with one, `BatchJob` records each
file it finishes, so a run that stopped continues where it left off, and a
running job can be **suspended** between two files. A dry run doesn't need
them, since it takes seconds and costs nothing. You'll use both in lesson 4,
when the calls are real and a run takes hours.

### The job reaches the browser

You'll watch the job in **ML Lab → Jobs**. That screen reads `jobDAO` from
the browser, so the job, with its dataset generator and crawler inside, travels from
the server to the browser, as JSON. That's what the client companions are
for: `FOAMDatasetGenerator.js` for the dataset generator, and foam3's `FileCrawler.js`
for the crawler. Without them, the browser couldn't create those two objects
from the JSON, and the job would arrive without its delegate. As in
[lesson 2](02-crawl-the-sources.md#client-and-server), a FOAM class that
travels has a server side and a client side.

> 🐒 **Curious?** foam3's
> [README for jobs](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/job/README.md),
> in `foam3/src/foam/core/job/README.md`, covers `Job` and `jobDAO` in more
> detail: how to write a job, how a browser submits one and polls it, the
> permissions involved, and how long finished jobs are kept.

## 4. `crawl-core` submits a job

Now the scripts. As lesson 2 promised, only `crawl-core` changes; `crawl-small`
and `crawl-foam3` stay exactly as they are. That's the reason they were split.

Open `journals/scripts.jrl` in your clone, and replace the whole `crawl-core`
entry with this one:

```js
p({
  "class": "foam.core.script.Script",
  "id": "crawl-core",
  "description": "Shared crawl code: a default for every setting, then the crawler, and a job that runs the generator over the files it finds. The crawl-* scripts set their values and run this one. Don't run it on its own.",
  "code": """
    import com.foamdev.ailab.FOAMDatasetGenerator;
    import foam.core.ai.dataset.FileCrawler;
    import foam.core.job.BatchJob;
    import foam.dao.DAO;

    if ( SOURCE_PATHS == void )
      throw new RuntimeException("crawl-core needs SOURCE_PATHS, the folders to crawl, so it cannot run on its own. Run crawl-small instead, or another crawl-* script that sets SOURCE_PATHS and then runs crawl-core.");

    // A default for every setting the calling script left out.
    if ( FILE_EXTENSIONS == void ) FILE_EXTENSIONS = new String[] { ".js", ".java", ".md" };
    if ( MAX_FILE_SIZE   == void ) MAX_FILE_SIZE   = 0L; // bytes; 0 = no limit
    if ( MAX_FILES       == void ) MAX_FILES       = 0;  // 0 = no limit
    if ( DRY_RUN         == void ) DRY_RUN         = true; // true = estimate the cost, call no LLM

    FileCrawler crawler = new FileCrawler(x);
    crawler.setSourcePaths(SOURCE_PATHS);
    crawler.setFileExtensions(FILE_EXTENSIONS);
    crawler.setMaxFileSize(MAX_FILE_SIZE);
    crawler.setMaxFiles(MAX_FILES);

    // The generator turns each file into chunks and prompts; a job runs it in the background.
    // costLabel is the label the LLM calls of this run are recorded under, after the calling script.
    FOAMDatasetGenerator generator = new FOAMDatasetGenerator(x);
    generator.setCrawler(crawler);
    generator.setDryRun(DRY_RUN);
    generator.setCostLabel("dataset/" + currentScript.getId());

    BatchJob job = new BatchJob(x);
    job.setDelegate(generator);
    ((DAO) x.get("jobDAO")).put(job);

    print("Job submitted. Watch it in ML Lab → Jobs: when it completes, its Output has the LLM usage of " +
      generator.getCostLabel() + ( DRY_RUN ? ", estimated." : "." ));
  """
})
```

What the new code does:

- **It creates the dataset generator** and gives it the crawler that `crawl-core` already set up.
- **`DRY_RUN` defaults to true,** so the dataset generator builds every call but sends none. Lesson 4 turns it off.
- **`costLabel` names the run,** after the script that ran `crawl-core`: `currentScript` is the script you pressed **Run** on, so `crawl-small` gives `dataset/crawl-small`. Section 5 records each LLM call of the run under that label.
- **It submits the job** with a `put` into `jobDAO`, and returns at once.

Rebuild with `-j`, so the new `crawl-core` replaces the old one:

```bash
./build.sh -Jdemo,vault -jc
```

Then run `crawl-small`. Its output is one line:

```
Job submitted. Watch it in ML Lab → Jobs: when it completes, its Output has the LLM usage of dataset/crawl-small, estimated.
```

The script ended, but the job may still be running. Open **ML Lab → Jobs**
and open the newest job, a `BatchJob`:

![The crawl-small job in ML Lab → Jobs, Completed, with a hint in Output](images/03-crawl-small-job.png)

- **Status:** `Completed`.
- **Status Msg:** the last file it worked on, `(11 / 11)`.
- **Output:** no numbers yet, but a hint:

```
No LLM usage of dataset/crawl-small recorded. To track it, add CostTrackingLLMService to the llmService stack in its CSpec.
```

Scroll up, and you'll find the dataset generator's settings inside the job, among
them **Dry Run**, **Cost Label** and **Started At**: the job travelled to the
browser with its delegate.

The job did its work: it cut all 11 files into chunks, and sent each chunk to
the LLM service as a dry run. But nothing counted the calls. The dataset generator
doesn't count them itself, on purpose: counting belongs in the service that
every LLM call goes through. The next section adds it there.

## 5. Count the cost: the cost tracker

### Decorators, a pattern FOAM uses everywhere

A **decorator** is an object that wraps another object of the same kind. It
implements the same interface, holds the other object as its **delegate**,
adds one thing of its own, and passes each call on:

```
caller → decorator A → decorator B → the real object
```

The caller only sees the interface, so it can't tell how many layers there
are. Each layer does one job, so layers can be stacked in any order, and
added, removed or swapped without touching the code that calls them.

FOAM uses this pattern everywhere, and you've already met it. Every DAO built
with `EasyDAO` is a chain of DAO decorators around the DAO that holds the
data, and `EasyDAO` assembles the chain from its settings. In `jobDAO`'s CSpec
in section 3, `setGuid(true)` adds a decorator that gives each new job an id,
and `setRuler(true)` adds one that runs the rules on each `put`. foam3's
[design patterns guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/DesignPatterns.md#decorator)
lists many more: for caching, validation, logging, and making a DAO read-only.

### `llmService` is built from decorators

The LLM service is built the same way. The dataset generator doesn't call a provider
such as Claude directly. It calls the
`llmService` from its context, and that service is a stack. foam3 defines it
in `foam3/src/foam/core/ai/services.jrl`:

```js
p({
  "class":"foam.core.boot.CSpec",
  "name":"llmService",
  "lazy":true,
  "serve":true,
  "authenticate":true,
  ...
  "serviceScript":"""
    return new foam.core.ai.llm.LoggingLLMService.Builder(x)
      .setDelegate(new foam.core.ai.llm.PMLLMService.Builder(x)
        .setDelegate(new foam.core.ai.llm.provider.ClaudeLLMService.Builder(x).build())
        .build())
      .build();
  """
})
```

Each layer is an `LLMService` that does one thing and passes the call on to
its delegate:

```
llmService = LoggingLLMService → PMLLMService → ClaudeLLMService
```

- **`LoggingLLMService`** logs each call.
- **`PMLLMService`** measures how long each call takes.
- **`ClaudeLLMService`** is the provider: it sends the call to Claude.

The dataset generator sees only `llmService`. To add a layer, or to swap Claude for
another provider, you change the CSpec, not the dataset generator.

### Add the cost tracker

The dataset generator sends every call to `llmService`, and so does anything else in
the app that calls an LLM. That makes the stack the right place to count the
cost: one layer that sees every call, real calls and dry runs alike.

That layer is foam3's `CostTrackingLLMService`. It records the tokens of each
call, with its label: the request's `agentName`, which our dataset generator sets to
its `costLabel`. Add it to the app's stack. Open `journals/services.jrl` in your
clone and add:

```js
p({
  "class": "foam.core.boot.CSpec",
  "name": "llmService",
  "description": "foam3's llmService, with CostTrackingLLMService added to the stack: it records the tokens of each call in llmCostDAO (ML Lab → LLM Costs), labelled by the request's agentName, the generator's costLabel.",
  "serviceScript": """
    return new foam.core.ai.llm.LoggingLLMService.Builder(x)
      .setDelegate(new foam.core.ai.llm.CostTrackingLLMService.Builder(x)
        .setDelegate(new foam.core.ai.llm.PMLLMService.Builder(x)
          .setDelegate(new foam.core.ai.llm.provider.ClaudeLLMService.Builder(x).build())
          .build())
        .build())
      .build();
  """
})
```

This overrides foam3's CSpec: same `name`, so the build merges the two entries,
as with any journal entry (lesson 2). Only `serviceScript` is given, so it
replaces foam3's; `lazy`, `serve`, `authenticate` and the client part still
come from foam3. Now the stack is:

```
llmService = LoggingLLMService → CostTrackingLLMService → PMLLMService → ClaudeLLMService
```

The tracker keeps four kinds of tokens apart, because providers charge them
at different rates: new input, input read from the provider's prompt cache,
input written to it, and output. Section 6 says more about the cache.

### Where the calls are recorded: `llmCostDAO`

The tracker doesn't keep the numbers to itself. For each call, it puts one
`LLMCost` record into a DAO, `llmCostDAO`: the call's label, whether it was a
dry run, and its four token counts. foam3 defines it in
`foam3/src/foam/core/ai/services.jrl`. Shortened:

```js
p({
  "class": "foam.core.boot.CSpec",
  "name": "llmCostDAO",
  "serve": true,
  "serviceScript": """
    return new foam.dao.EasyDAO.Builder(x)
      .setOf(foam.core.ai.llm.LLMCost.getOwnClassInfo())
      .setSeqNo(true)
      .setJournalType(foam.dao.JournalType.NO_JOURNAL)
      .setFixedSize(new foam.dao.FixedSizeDAO.Builder(x)
        .setComparator(foam.mlang.MLang.DESC(foam.core.ai.llm.LLMCost.ID))
        .setSize(100000)
        .build())
      .setOrder(new foam.mlang.order.Comparator[] { foam.mlang.MLang.DESC(foam.core.ai.llm.LLMCost.ID) })
      .setRuler(false)
      .build();
  """,
  ...
})
```

Each setting is one more DAO decorator that `EasyDAO` adds to the chain:

- **`setSeqNo(true)`** numbers the records 1, 2, 3, … as they are put. Nothing about a call makes it unique, two calls can have the same label and the same tokens, so each record needs an `id` of its own.
- **`NO_JOURNAL`:** the records live in memory, like `jobDAO`'s, and are gone when the server restarts. An app that wants to keep them overrides this CSpec with a journal type, such as `SINGLE_JOURNAL`. The tracker doesn't change.
- **`setFixedSize`** keeps the newest 100,000 records and removes older ones, so the DAO can't grow without limit while the server runs. A full crawl of foam3 makes about 7,000 calls.
- **`setOrder`** lists the newest records first, highest `id` first.
- **`setRuler(false)`:** no rules run on it.
- **`"serve": true`:** the browser can read the records. **ML Lab → LLM Costs** shows them as a table.

`LLMCost` also implements `CreatedAware`, so `EasyDAO` adds one more decorator
without being asked: it sets each record's `created` time as it's put.

The tracker itself only creates and puts. From `CostTrackingLLMService`, in
`foam3/src/foam/core/ai/llm/CostTrackingLLMService.js`:

```java
LLMCost cost = new LLMCost();
cost.setLabel(options.getAgentName());
cost.setDryRun(options.getDryRun());
cost.setInputTokens(response.getInputTokens());
cost.setCacheReadTokens(response.getCacheReadTokens());
cost.setCacheWriteTokens(response.getCacheWriteTokens());
cost.setOutputTokens(response.getOutputTokens());
dao.put(cost);
```

Each call is a new record, and no record is changed afterwards, so the find,
copy, change, put of section 3 isn't needed here.

### The job adds up its calls

At the start of a run, the dataset generator's `collectBatches` notes the time in its
`startedAt` property. When the last file is done, `completeBatches` adds up the
records with the run's label, made since then, and writes the sums to the
job's output. From `AbstractDatasetGenerator`, in
`foam3/src/foam/core/ai/dataset/AbstractDatasetGenerator.js`:

```java
Sink[] sums = new Sink[] {
  COUNT(),
  SUM(LLMCost.INPUT_TOKENS),
  SUM(LLMCost.CACHE_READ_TOKENS),
  SUM(LLMCost.CACHE_WRITE_TOKENS),
  SUM(LLMCost.OUTPUT_TOKENS)
};
costs.where(AND(
  EQ(LLMCost.LABEL,    getCostLabel()),
  EQ(LLMCost.DRY_RUN,  getDryRun()),
  GTE(LLMCost.CREATED, getStartedAt())
)).select(new Sequence.Builder(x).setArgs(sums).build());
```

This is FOAM's query language, **mlang**, in Java:

- **`where`** narrows the DAO to the records that match a predicate: here, the run's label, the same dry-run setting, and created at or after `startedAt`.
- **`select`** sends each matching record to a **sink**. `COUNT()` counts them, and each `SUM` adds up one property. A `Sequence` passes each record to all five sinks, so one pass over the records fills them all.

The query runs in the DAO, on the server. No records are copied out to be
added up by hand.

If another job used the same label at the same time, its calls would be
counted too. With one job per script at a time, as in this series, the sums
are the job's own.

### Run it again

Rebuild with `-j`, so the new `llmService` entry is loaded, and run
`crawl-small` again. This time, the job's **Output** has the numbers:

```
LLM usage of dataset/crawl-small during this job (dry run, estimate): 156 calls, 110,747 input tokens, 0 cache read, 0 cache write, at most 319,488 output tokens.
```

Open **ML Lab → LLM Costs**: one row per call, newest at the top, 156 for
this job. The first job's calls aren't there: nothing was recording yet.

![ML Lab → LLM Costs, with a row for each call of the crawl-small job](images/03-llm-costs.png)

## 6. Read the estimate

### How a dry run is answered

When a call is marked as a dry run, the provider doesn't send it. It builds
the request as for a real call, and answers with an **estimate** instead:

- **Input tokens:** a quarter of the request's characters. A common rule of thumb: a token is about four characters of English or code.
- **Output tokens:** `maxTokens`, the most the reply could be, 2,048 by default. A real reply is usually much shorter, so this is a ceiling.

foam3's providers all do this, so a dry run can't cost money. The tracker
records these estimates as it does real replies, marked as a dry run.

### The estimate for all of foam3

Run `crawl-foam3`, wait until its job completes in **ML Lab → Jobs**, and
open it. **Output** has one line:

<!-- TODO: re-run crawl-foam3 for fresh numbers (wider definitions, longer prompt). -->

```
LLM usage of dataset/crawl-foam3 during this job (dry run, estimate): 6,796 calls, 5,542,899 input tokens, 0 cache read, 0 cache write, at most 13,918,208 output tokens.
```

Your numbers will differ a little, with the foam3 version.

- **6,796 calls** for 4,073 files: one call per chunk, and many files give more than one chunk.
- **5.5 million input tokens:** about 800 per call, prompt and chunk together.
- **0 cache read and write:** a dry run can't know what the provider will cache.
- **At most 13.9 million output tokens:** 6,796 × 2,048, the ceiling.

### From tokens to money

Providers price input and output tokens per million, and output usually
costs several times more than input. The cost of a run is:

```
input tokens ÷ 1,000,000 × input price  +  output tokens ÷ 1,000,000 × output price
```

As an example, take an input price of $1 and an output price of $5 per
million tokens. These are round numbers for the arithmetic, not a real
provider's prices; look those up on the provider's pricing page.

- **Input:** 5.54 × $1 = $5.54.
- **Output, at most:** 13.92 × $5 = $69.60.
- **In all, at most about $75.**

The output figure is the ceiling. Three short samples per chunk need far
fewer than 2,048 tokens, so the real cost is lower, and lesson 4 shows how
much. With [Ollama](https://ollama.com), which runs on your own machine,
the calls cost nothing but time.

### Where the input goes

About 800 input tokens per call, but the chunk isn't all of it: the system
prompt from `buildSystemPrompt` is sent with every call, the same text each
time. It's roughly a quarter of the input.

Repeated text like this is what a provider's **prompt cache** is for: when
the start of a request matches a recent one, the provider can read it from
its cache, and charges much less for those tokens. Whether it does depends
on the provider and the request. Some cache only the parts a request marks
for caching, others only prompts above a minimum length, and the cache
expires after a while. foam3's providers don't mark anything yet, and this
prompt is short, so expect the cache numbers to stay at 0 for now. They are
counted apart so that, when caching does apply, the job's output and
**LLM Costs** show it, and the cost can be worked out at the cheaper rate.

## 7. Widen the crawl: FOAM-Recipes

foam3 is one source. A second is the app you built in the
[FOAM tutorial](https://github.com/foam-foundation/foam3/blob/development/doc/tutorials/foam-tutorial.md),
FOAM-Recipes: real application code, built on FOAM, rather than FOAM itself.

Write a `crawl-recipes` script yourself, in `journals/scripts.jrl`, following
`crawl-foam3`:

- **Id:** `crawl-recipes`
- **Description:** `The FOAM-Recipes app (../FOAM-Recipes/src), cloned next to this one.`
- **Code:** set `SOURCE_PATHS` to `../FOAM-Recipes/src`, then run `crawl-core`.

<details>
<summary>Show the script</summary>

```js
p({
  "class": "foam.core.script.Script",
  "id": "crawl-recipes",
  "description": "The FOAM-Recipes app (../FOAM-Recipes/src), cloned next to this one.",
  "code": """
    String[] SOURCE_PATHS = new String[] { "../FOAM-Recipes/src" };

    runScript("crawl-core");
  """
})
```

</details>

`../` goes up one folder from your clone, where the server runs, so the path
works wherever the two clones sit, as long as they are next to each other.
If you cloned FOAM-Recipes somewhere else, use that path instead.

Only `src`: FOAM-Recipes' other files are its build and journals, and its
`foam-tutorial.md` only points to foam3's tutorial, which `crawl-foam3`
already covers.

Rebuild with `-j`, run `crawl-recipes`, and check its job's output.
<!-- TODO: crawl-recipes numbers from Vesna's run: files, calls, tokens. -->

The new source is one short script, and `crawl-core`, the dataset generator and the
job didn't change.

## 8. The problem for the next lesson

You know what a run will cost. Next, you spend it: turn `DRY_RUN` off, and
the same job makes the calls for real. That brings new problems:

- **A real run takes hours.** You'll want to pause it, and to continue later, without paying again for the files already done.
- **A server restart loses the job,** since `jobDAO` lives in memory. The work already done must not be lost with it.
- **The samples need a home.** Each reply holds training samples, and they must be stored, so you can review them later.

`BatchJob`'s run key and checkpoints, and its **Suspend** action, are made for
exactly this. Lesson 4 puts them to work.

## 9. Checkpoint

- [ ] `src/com/foamdev/ailab/FOAMDatasetGenerator.java` and its companion `FOAMDatasetGenerator.js` exist, and both are listed in `src/com/foamdev/ailab/pom.js`.
- [ ] `crawl-small` prints `Job submitted…`, and its job's **Status Msg** ends with `(11 / 11)`.
- [ ] `journals/services.jrl` has the `llmService` entry with `CostTrackingLLMService` in its stack.
- [ ] **ML Lab → Jobs** shows the `crawl-small` job as `Completed`, with `LLM usage of dataset/crawl-small during this job (dry run, estimate): 156 calls, …` in **Output**.
- [ ] **ML Lab → LLM Costs** has a row for each of its calls.
- [ ] `crawl-foam3`'s job reports about 6,800 calls.
- [ ] `crawl-recipes` is listed on **Admin → Scripts**, and its job completes.

Compare with the `lesson-03` tag: `git diff lesson-02 lesson-03`.

## 10. Troubleshooting

See also the [Tips](tips.md) page.

- **The build fails on `FOAMDatasetGenerator`.** Check both files are in `src/com/foamdev/ailab/`, and listed in `pom.js` as in section 2. See [A handwritten Java class with a client companion](tips.md#a-handwritten-java-class-with-a-client-companion) on the Tips page.
- **`crawl-small` fails with an error that names `FOAMDatasetGenerator`.** The build didn't include the class: check `pom.js`, and rebuild.
- **The job's Output is empty.** Your `foam3` is older than this lesson's: run `git submodule update` and rebuild with `-c`.
- **The job's Output says `No LLM usage of …`, after section 5.** The `llmService` entry in `journals/services.jrl` is missing, or the build kept an old copy: rebuild with `-j`.
- **ML Lab → LLM Costs is empty after a restart.** That's expected: `llmCostDAO` lives in memory.
- **`crawl-recipes` reports 0 files.** FOAM-Recipes isn't next to your clone. Check where it is, and adjust the path in the script.

## Next

[Lesson 4: Generate samples](README.md#roadmap): turn `DRY_RUN` off and make
the calls for real, in a job you can pause and resume, and store the samples.
