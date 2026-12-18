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
and the output the model should learn to give. Lesson 0's sample, the one
[Neural Network Training Demystified](../foundations/Neural-Network-Training-Demystified.md#the-sample)
follows through one training step, was about the capital of France. Ours are
about FOAM.

Writing data samples by hand would take far too long: depending on the size of the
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
  "output": "foam.ENUM({
    package: 'com.foamdev.cook',
    name: 'IngredientCategory',
    values: [
      { name: 'FISH' },
      { name: 'DAIRY' },
      { name: 'EGGS' }
    ]
  })"
}
```

```json
{
  "instruction": "Add a VEGETABLE category to this enum.",
  "input": "foam.ENUM({
    package: 'com.foamdev.cook',
    name: 'IngredientCategory',
    values: [
      { name: 'FISH' },
      { name: 'EGGS' }
    ]
  })",
  "output": "foam.ENUM({
    package: 'com.foamdev.cook',
    name: 'IngredientCategory',
    values: [
      { name: 'FISH' },
      { name: 'EGGS' },
      { name: 'VEGETABLE' }
    ]
  })"
}
```

The first has no input: the instruction says it all. The second gives the
model code to work on, in `input`. A model trained on many samples like these
learns how FOAM code is written, and what a developer asks for when they
write it.

The LLM can do this only because it's told to. Each piece of code goes out
with a **prompt**, the text that asks the LLM for exactly this: a few samples,
as JSON, that teach the FOAM patterns the piece shows. The prompt decides
what the samples are like, so the better the prompt, the better the samples,
and the better the trained model. You'll write a first, simple version of it
in section 2, and improve it in lesson 4, once you can see the samples it
produces.

### Two problems: the cost, and a long run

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
background and shows its progress. And we mark every LLM call the job makes
as a **dry run**: the job builds each call as a real run would, but the LLM
provider doesn't send it, and answers with an estimate of its tokens instead.
When the job is done, it tells us what the calls would cost. In the next
lesson, we switch the dry run off, and the same job makes the calls for real.

## 2. From files to LLM calls: the dataset generator

### What happens to each item

Remember that in lesson 2, the crawler gave us a list of **items**. In our app, an item is
a file: the path of one FOAM source file, from foam3, and later from
FOAM-Recipes. For each of those items, the dataset is built in a few steps:

1. **Chunk:** cut the item's text into meaningful pieces. We try to cut out self-contained pieces, such as one model, and fall back on cutting by size only when nothing better fits.
2. **Prompt:** wrap each piece in a prompt that asks for training samples.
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
1 to 4 for each. It is abstract: the app writes the methods that depend on
what its items are and what it wants to learn from them. In this lesson, we
write three of them:

- **`chunk()`:** how to cut one item's text into pieces.
- **`categoryOf()`:** a category for each item, such as `js` or `markdown` in our case.
- **`buildSystemPrompt()`:** the system prompt, the part of the prompt that sets out the task.

We leave its other methods as they are for now.

### Why cut files into chunks?

A training sample teaches one thing at a time, and an LLM call has a size
limit. A whole file is often too long, and mixes many ideas. So each file is
cut into chunks, and each chunk becomes one call.

Where to cut depends on what kind of content is in the file. So the
dataset generator sorts each file into a **category** first, and the category also
goes into the prompt, so the LLM knows what it's looking at. We distinguish
these:

- **`test`:** any file in a `test` folder. Tests show how code is used, which makes good samples of their own, so they get a category whatever their file type.
- **`flow`:** it holds [flows](https://github.com/foam-foundation/foam3/blob/development/doc/guides/Reflow.md): interactive documents that mix text with commands you can run, stored as journal entries. Lesson 0's welcome page is a simple one, with text only.
- **`js`:** FOAM models, written in JavaScript. One model, one `foam.CLASS`, is a natural unit: it's one idea, with its properties and methods together.
- **`java`:** Java code, such as classes and their methods.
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
class that extends a modelled base: 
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
    return """
      You are an expert FOAM3 developer writing training data. FOAM3 is a JavaScript and Java \
      framework: models are declared with foam.CLASS({...}), and FOAM generates both the \
      JavaScript and the Java from them.

      You will receive one chunk of real FOAM3 source (category: %s). Write up to %d \
      instruction-answer pairs that teach the FOAM patterns this chunk shows. Fewer good \
      pairs beat more weak ones; return none if the chunk shows no FOAM pattern.

      Each output is code that answers its instruction. Don't copy the chunk as it is: \
      keep only what the instruction needs, adapt it to the instruction, or generalize it, \
      so that each pair teaches one pattern.

      Return ONLY a JSON object, with no markdown around it:
      {"samples": [{"instruction": "...", "input": "...", "output": "..."}]}""".formatted(category, getSamplesPerChunk());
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

The class implements the three methods listed above, plus a few helpers.

As you may recall from lesson 2, an object travels between the server and the
browser as JSON: FOAM writes it as JSON on one side, and creates it again from
the JSON on the other. A handwritten class needs a few extra lines for that,
which you'll find at the top of the class. Lesson 2 listed them in [What a handwritten class needs to cross
the network](02-crawl-the-sources.md#what-a-handwritten-class-needs-to-cross-the-network):

- **Two constructors:** the no-argument one, so FOAM can create the dataset generator from JSON, and the one that takes the context.
- **Two `ClassInfo` methods,** so FOAM knows the class, both when it writes the dataset generator as JSON and when it creates one from JSON.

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
      .setOrder(new foam.mlang.order.Comparator[] { foam.mlang.MLang.DESC(foam.core.job.Job.CREATED) })
      .build();
  """,
  ...
})
```

The `serviceScript` is BeanShell, like the scripts in
[lesson 2](02-crawl-the-sources.md#three-languages), so it reads as Java:
`new foam.mlang.order.Comparator[] { ... }` is a Java array, here with one
sort order in it. See the
[BeanShell manual](https://beanshell.github.io/v2/manual/bshmanual2.html) for
more.

How it works:

- **You submit a job by putting it into `jobDAO`.** That's an ordinary `put`, as with any DAO. `setGuid(true)` gives the job an id, and the `put` returns at once; the work hasn't started yet.
- **foam3 starts each new job for you.** A **rule** on `jobDAO`, FOAM's way to run code when a DAO changes, here when a new job is added, hands the job to the server's thread pool, which runs `execute`. That's what `setRuler(true)` turns on. Many jobs can be submitted at once, and the pool runs them as it has threads free. Rules get a lesson of their own in lesson 5, where we write one.
- **The job reports as it goes, through `jobDAO`,** so anyone looking at the job sees how far it is. `reportProgress` updates the stored job the FOAM way, explained in the note below.
- **Its status tells you where it is:** `SCHEDULED` when submitted, `RUNNING`, then `COMPLETED`, or `FAILED` with the error.
- **`"serve": true`** makes the server offer `jobDAO` to the browser, as in lesson 1, so a screen in the app can show the jobs.
- **`setOrder`** lists the newest jobs first, by the time each was created.

> [!IMPORTANT]
> **To change a stored object: find, clone, change, put.** The objects a DAO
> returns are immutable: in Java, the object `find` returns is frozen, and
> calling a setter on it fails. To change an object, you clone it, change
> the clone, and put the clone back, which replaces the stored object:
>
> 1. **Find** it again by its primary key, usually its `id`, rather than changing an instance you're already holding: someone else may have changed the stored object since you got yours.
> 2. **Clone** it with `fclone()`.
> 3. **Change** the clone.
> 4. **Put** the clone back into the DAO.
>
> [`reportProgress`](https://github.com/foam-foundation/foam3/blob/8cf5ce60bd61ae6fcc817d9dbd60520af4065ef6/src/foam/core/job/Job.js#L199-L212)
> works this way: it finds the job in `jobDAO`, takes its
> current status from there, for example a request from the browser to
> suspend it, sets the progress and status message, and puts the job back.
> It's an easy step to forget, and the error it causes is often far from the
> line that caused it. See also [Changing a stored object](tips.md#changing-a-stored-object)
> on the Tips page.

> [!NOTE]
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

- **It creates the dataset generator** and gives it the `FileCrawler` crawler.
- **`DRY_RUN` defaults to true,** so the dataset generator builds every call but sends none. Lesson 4 turns it off.
- **`costLabel` names the run after the parent script,** the one that triggered `crawl-core`: `currentScript` is that script, so `crawl-small` gives `dataset/crawl-small`. Section 5 records each LLM call of the run under that label.
- **It submits the job** with a `put` into `jobDAO`, and returns at once.

Rebuild with `-j`, so the new `crawl-core` replaces the old one:

```bash
./build.sh -Jdemo,vault -jc
```

Then run `crawl-small`: open **ML Lab → Scripts**, open `crawl-small`, press
**Run**, and confirm.

> [!TIP]
> To find a script quickly, click the search box above the table and choose
> **Full-Text Search**. That puts `TEXT:` in the box; type part of the name
> after it, such as `crawl`, and the table shows only the scripts that match.

The script's output is one line:

```
Job submitted. Watch it in ML Lab → Jobs: when it completes, its Output has the LLM usage of dataset/crawl-small, estimated.
```

The script ended, but the job may still be running. Open **ML Lab → Jobs**:
the newest job is at the top.

![ML Lab → Jobs, with the crawl-small job, Completed](images/03-jobs.png)

Its **Title** is `BatchJob`, the kind of job `crawl-core` submitted. Click
the row to see the job's details:

![The crawl-small job in ML Lab → Jobs, Completed, with a hint in Output](images/03-crawl-small-job.png)

- **Status:** `Completed`.
- **Status Msg:** the last file it worked on, `(11 / 11)`.
- **Output:** no numbers yet, but a hint:

```
No LLM usage of dataset/crawl-small recorded. To track it, add CostTrackingLLMService to the llmService stack in its CSpec.
```

Scroll up, and you'll find the dataset generator's settings inside the job, among
them **Dry Run** and **Cost Label**: the job travelled to the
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

Our entry has the same `name` as foam3's, so the build merges the two, as with
any journal entry (lesson 2): each property our entry sets replaces foam3's,
and each property it leaves out keeps foam3's value. Ours sets only
`description` and `serviceScript`, so `lazy`, `serve`, `authenticate` and the
client part stay as foam3 defines them. Now the stack is:

```
llmService = LoggingLLMService → CostTrackingLLMService → PMLLMService → ClaudeLLMService
```

### Where the calls are recorded: `llmCostDAO`

The tracker doesn't keep the numbers to itself. For each call, it puts one
`LLMCost` record into a DAO, `llmCostDAO`: the call's label, its session id
(for a dataset job's calls, the job's id), the model, whether it was a dry
run, and its tokens. The tokens are kept as four counts, because
providers charge them at different rates: new input, input read from the
provider's prompt cache, input written to it, and output. Section 6 says more
about the cache.

Here are the relevant parts of foam3's definition of `llmCostDAO`, from
`foam3/src/foam/core/ai/services.jrl`:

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

What each setting does:

- **`setSeqNo(true)`** numbers the records 1, 2, 3, … as they are put. Nothing about a call makes it unique, two calls can have the same label and the same tokens, so each record needs an `id` of its own.
- **`NO_JOURNAL`:** the records live in memory, like `jobDAO`'s, and are gone when the server restarts.
- **`setFixedSize`** keeps the newest 100,000 records and removes older ones. Some LLM jobs make many calls: our crawl of all of foam3, for example, makes thousands. Even in memory, the records would add up to a large table on a server that runs for a long time, and in most cases the old ones aren't needed. An app that does need the history overrides this CSpec: it removes `setFixedSize`, and adjusts the journal type, for example to `SINGLE_JOURNAL`, so the records survive a restart. The tracker doesn't change.
- **`setOrder`** lists the newest records first, highest `id` first.
- **`setRuler(false)`:** no rules run on it.
- **`"serve": true`:** the browser can read the records. **ML Lab → LLM Costs** shows them as a table.

### What the records give you

- **A row for every LLM call** the app makes through `llmService`, from the dataset generator or anything else: when it was made, its label, the model, and its tokens. For a dry run, it's the model the estimate is for, shown as `dry run: ` and the model. In **ML Lab → LLM Costs**, **Filters** narrows the table to one label, and **Export** saves the rows, for example for a spreadsheet.
- **A summary in the job's output.** When a dataset job completes, it adds up its own calls, the ones with its id as their session id, and writes the sums to its **Output**.
- **Labels you choose.** The label is how you tell work apart in the table, so give each kind of work its own: `crawl-core` uses `dataset/` and the script's name.

### Run it again

Rebuild with `-j`, so the new `llmService` entry is loaded, and run
`crawl-small` again. This time, the job's **Output** has the numbers:

```
LLM usage of dataset/crawl-small during this job (dry run, estimate): 156 calls, 111,288 input tokens, 0 cache read, 0 cache write, at most 319,488 output tokens.
```

Open **ML Lab → LLM Costs**: one row per call, newest at the top, 156 for
this job.

![ML Lab → LLM Costs, with a row for each call of the crawl-small job](images/03-llm-costs.png)

## 6. Read the estimate

### How a dry run is answered

When a call is marked as a dry run, the provider doesn't send it. It builds
the request as for a real call, and answers with an **estimate** instead:

- **Input tokens:** a quarter of the request's characters. A common rule of thumb: a token is about four characters of English or code.
- **Output tokens:** `maxTokens`, the most the reply could be, 2,048 by default. A real reply is usually much shorter, so this is a ceiling.

foam3's built-in provider connectors all do this, so a dry run can't cost money. The tracker
records these estimates as it does real replies, marked as a dry run.

### The estimate for all of foam3

Now for all of foam3. First, check that `crawl-foam3` in
`journals/scripts.jrl` has the size limit from the end of
[lesson 2](02-crawl-the-sources.md#8-widen-the-crawl):

```java
long MAX_FILE_SIZE = 100000L; // 100 KB
```

Without it, the crawl also takes a few very large files, and your numbers
come out much higher than the ones below. If it's missing, add it under the
`SOURCE_PATHS` line, and rebuild with `./build.sh -Jdemo,vault -jc`.

Then go back to **ML Lab → Scripts**, open `crawl-foam3`,
press **Run**, and confirm. The job takes longer than `crawl-small`'s, as it
works through about 4,000 files. Open **ML Lab → Jobs**: the job's **Progress**
and **Status Msg** show how far it is, and **Refresh** updates them. Wait
until its **Status** is `Completed`. Then
click its row to see the job's details. **Output** has one line:

```
LLM usage of dataset/crawl-foam3 during this job (dry run, estimate): 7,891 calls, 6,213,111 input tokens, 0 cache read, 0 cache write, at most 16,160,768 output tokens.
```

Your numbers will differ a little, with the foam3 version.

- **7,891 calls** for 4,074 files: one call per chunk, and many files give more than one chunk.
- **6.2 million input tokens:** about 800 per call, prompt and chunk together.
- **0 cache read and write:** a dry run can't know what the provider will cache.
- **At most 16.2 million output tokens:** 7,891 × 2,048, the ceiling.

### From tokens to money

Providers price input and output tokens per million, and output usually
costs several times more than input. The cost of a run is:

```
input tokens ÷ 1,000,000 × input price  +  output tokens ÷ 1,000,000 × output price
```

As an example, take an input price of $1 and an output price of $5 per
million tokens. These are round numbers for the arithmetic, not a real
provider's prices. Prices differ from model to model: look up the ones for
the model in the **Model** column of **LLM Costs**, on the provider's
pricing page.

- **Input:** 6.21 × $1 = $6.21.
- **Output, at most:** 16.16 × $5 = $80.80.
- **In all, at most about $87.**

The output figure is the ceiling. The prompt asks for up to three samples
per chunk, the default of `samplesPerChunk`, and three short samples need far
fewer than 2,048 tokens, so the real cost is lower, and lesson 4 shows how
much. With [Ollama](https://ollama.com), which runs on your own machine,
the calls cost nothing but time.

### Where the input goes

Earlier, we said the input comes to about 800 tokens per call, prompt and
chunk together: 6,213,111 tokens for 7,891 calls is 787 with the following tokens split approximation:

- **The system prompt** from `buildSystemPrompt`: about 200 tokens, about 780 characters at four characters per token. It's the same text in every call, apart from the category.
- **The request around it:** the model's name, the settings, and the line that names the chunk's category and file: about 50 tokens.
- **The chunk itself:** the rest, about 550 tokens, some 2,200 characters.

So the system prompt's 200 tokens are a quarter of a call's 800 input tokens.

Text repeated in every call, like the system prompt, is what a provider's **prompt cache** is for: when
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

Only `src`, where the app's own code is. The rest of FOAM-Recipes would add
nothing new: its `foam3` folder is a copy of the foam3 that `crawl-foam3`
already covers, the `build` folder that a build creates holds generated code,
and its other files are build scripts, journals and deployment settings.

Rebuild with `-j`, run `crawl-recipes`, and check its job's output. Its
**Status Msg** ends with `(22 / 22)`, and **Output** has one line:

```
LLM usage of dataset/crawl-recipes during this job (dry run, estimate): 27 calls, 26,918 input tokens, 0 cache read, 0 cache write, at most 55,296 output tokens.
```

22 files and 27 calls: a small app next to foam3's thousands, and cheap to
add. What it brings is different: FOAM as an app uses it, rather than FOAM
itself.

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
- **`crawl-foam3` makes far more calls than 7,891.** Its `MAX_FILE_SIZE` line from lesson 2 is missing, so a few very large files are crawled too. Add it as in section 6, and rebuild with `-j`.
- **`crawl-recipes` reports 0 files.** FOAM-Recipes isn't next to your clone. Check where it is, and adjust the path in the script.

## Next

[Lesson 4: Generate samples](README.md#roadmap): turn `DRY_RUN` off and make
the calls for real, in a job you can pause and resume, and store the samples.
