# Lesson 3: Make it a job, and know the cost

Lesson 2 ended with a list of about 4,000 files. Each of them will soon be
sent to an LLM, piece by piece, and with a paid API every call costs money.
In this lesson you turn the files into the calls a real run would make, run
them as a background job, and find out what they would cost, all without
calling the LLM once.

**What you'll learn:**

- How the dataset generator turns a file into LLM calls, and how to write the app's own generator as a handwritten Java class with a client companion
- What a job is in FOAM: how it is submitted, run in the background, and watched while it works
- How `BatchJob` drives any `Batchable`, such as the generator, one item at a time
- How the `llmService` is built from decorators, and how the app adds one to it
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

## 2. From files to LLM calls: the generator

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
returns the list of items, and `fetch` returns one item's text. The generator
only ever sees those two things, an item's id and its text. With a
`FileCrawler`, as here, an item is a file path; with another crawler, it
could be a web page, or a row in a DAO, and the generator would work the same
way.

The generator calls the crawler, then works through the items and does steps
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
generator sorts each file into a **category** first, and the category also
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

### The app's own generator

Now let's start our own dataset generator, `FOAMDatasetGenerator`. It's the
first class we write for the app.

Lesson 2 showed two ways to write a class's Java in FOAM: [embedded in the
model](02-crawl-the-sources.md#embedded-in-the-model), or [in a handwritten
`.java` file](02-crawl-the-sources.md#in-a-handwritten-java-file). Our
generator is the second kind. It has no properties of its own: every
setting, such as `maxChunkSize` and `samplesPerChunk`, comes from
`AbstractDatasetGenerator`. All it adds is server logic, so we write it as a
plain Java class, as lesson 2 suggested for that case, and as foam3 did with
`FileCrawler`. Your IDE then treats it as any Java file, with completion and
compile errors as you type.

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
```

The methods are the three that `AbstractDatasetGenerator` leaves to the app,
`categoryOf`, `chunk` and `buildSystemPrompt`, plus two helpers,
`chunkModels_` and `chunkBySize_`. `chunk` asks `categoryOf` first: a `js`
file is cut per definition, with `chunkModels_`, and every other category by
size, with `chunkBySize_`. A JavaScript file with no definitions in it falls
back to `chunkBySize_` too.

The lines at the top are the ones lesson 2 listed in [What a handwritten
class needs to cross the network](02-crawl-the-sources.md#what-a-handwritten-class-needs-to-cross-the-network):

- **Two constructors:** the no-argument one, so FOAM can create the generator from JSON, and the one that takes the context.
- **Two `ClassInfo` methods,** so the generator's JSON names `FOAMDatasetGenerator`, and FOAM can create one from it.
- **`fclone()`:** FOAM copies objects often; `BatchJob`, for example, saves a copy of the job, generator included, after every item. The copy must be a `FOAMDatasetGenerator` too, not an instance of the abstract parent, so the class says how to make one.

The prompt is a first version. It's enough to count what a run costs, and
lesson 4 improves it, once you can see the samples it produces.

### Its client companion

The generator will travel to the browser: you'll see it inside a job, in
section 4. A handwritten `.java` file gives the browser nothing, so the class
needs a **client companion**, a model with the same name and no code. Create
`src/com/foamdev/ailab/FOAMDatasetGenerator.js`:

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

It only registers the class name for the browser, which then knows it's an
`AbstractDatasetGenerator`, with all its properties. foam3's `FileCrawler`
has the same pair: `FileCrawler.java` for the server, and a `FileCrawler.js`
companion.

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

The same name appears twice, for two files:

- **In `files`, with `flags: 'js'`:** the companion, `FOAMDatasetGenerator.js`, for the browser only. Without `java` in its flags, the build generates no Java from it, which would clash with yours.
- **In `javaFiles`:** the handwritten `FOAMDatasetGenerator.java`, compiled for the server as it is.

## 3. Jobs in FOAM

### What a job is for

Some work takes longer than a request should: an import, a report, or
thousands of LLM calls. A **job** is FOAM's way to run such work on the server,
in the background, while the caller goes on with something else and checks
on it from time to time.

foam3's jobs live in `foam3/src/foam/core/job`. The key points:

- **A job is an object, `foam.core.job.Job`,** with an `execute` method that does the work, and properties that report on it: `status`, `progress`, `statusMsg` and `output`.
- **You submit a job by putting it into `jobDAO`.** That's an ordinary `put`, as with any DAO. It returns at once, with the job's id; the work hasn't started yet.
- **A rule on `jobDAO` hands each new job to the server's thread pool,** which runs `execute`. Many jobs can be submitted at once, and the pool runs them as it has threads free.
- **The job reports as it goes.** It updates its progress and status message in `jobDAO`, so anyone looking at the job sees how far it is.
- **Its status tells you where it is:** `SCHEDULED` when submitted, `RUNNING`, then `COMPLETED`, or `FAILED` with the error.

> [!IMPORTANT]
> **`jobDAO` lives in memory only.** A job is a request being worked on, not
> a record: it doesn't survive a restart, and finished jobs are removed after
> a day. Anything worth keeping, such as the samples in lesson 4, the job
> writes to a DAO that does persist.

### `BatchJob`: one item at a time

Many jobs have the same shape: get a list of items, then do the same thing to
each. foam3 has a job for exactly that, `BatchJob`, in
`foam3/src/foam/core/job/BatchJob.js`. It doesn't know what the items are. It
drives a **delegate** that implements the `Batchable` interface, in
`foam3/src/foam/core/job/Batchable.js`:

- **`collectBatches()`:** return the list of items.
- **`processBatch(item)`:** do the work for one item.
- **`completeBatches(job)`:** called once, after the last item, for work on the whole run, such as a summary in the job's output.

`BatchJob` calls `collectBatches` once, then `processBatch` for each item,
and reports its progress after each one: the job's status message names the
item, such as `foam3/doc/fbe/u3.md (11 / 11)`. At the end it calls
`completeBatches`.

`AbstractDatasetGenerator` is a `Batchable`. Its `collectBatches` asks the
crawler for the files; its `processBatch` chunks one file and makes one LLM
call per chunk; its `completeBatches` writes what the run cost. So the job is
a `BatchJob` with the generator as its delegate, and the crawler inside the
generator:

```
BatchJob
  └─ delegate: FOAMDatasetGenerator
       └─ crawler: FileCrawler
```

`BatchJob` can do more: with a **run key**, it remembers which items are done,
so a run that stopped can continue where it left off, and a running job can
be **suspended**. You'll need both in lesson 4, when the calls are real and a
run takes hours.

### The job reaches the browser

You'll watch the job in **ML Lab → Jobs**. That screen reads `jobDAO` from
the browser, so the job, with its generator and crawler inside, travels from
the server to the browser, as JSON. That's what the client companions are
for: `FOAMDatasetGenerator.js` for the generator, and foam3's `FileCrawler.js`
for the crawler. Without them, the browser couldn't create those two objects
from the JSON, and the job would arrive without its delegate. As in
[lesson 2](02-crawl-the-sources.md#client-and-server), a FOAM class that
travels has a server side and a client side.

> 🐒 **Curious?** foam3's
> [Jobs guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/Jobs.md)
> covers jobs in more detail: groups that run one at a time, permissions to
> submit a job, polling from the browser, and checkpoints.

## 4. `crawl-core` submits a job

Now the scripts. As lesson 2 promised, only `crawl-core` changes; `crawl-small`
and `crawl-foam3` stay exactly as they are. That's the reason they were split.

Open `journals/scripts.jrl` in your clone, and change `crawl-core` in three
places.

1. **The imports**, at the top of its `code`:

   ```java
   import com.foamdev.ailab.FOAMDatasetGenerator;
   import foam.core.ai.dataset.FileCrawler;
   import foam.core.job.BatchJob;
   import foam.dao.DAO;
   ```

2. **A new setting**, after the other defaults:

   ```java
   if ( DRY_RUN         == void ) DRY_RUN         = true; // true = estimate the cost, call no LLM
   ```

3. **The job**, after the two `print` lines at the end:

   ```java
   // The generator turns each file into chunks and prompts; a job runs it in the background.
   // costLabel is the label this run's cost is logged under, after the calling script.
   FOAMDatasetGenerator generator = new FOAMDatasetGenerator(x);
   generator.setCrawler(crawler);
   generator.setDryRun(DRY_RUN);
   generator.setCostLabel("dataset/" + currentScript.getId());

   BatchJob job = new BatchJob(x);
   job.setDelegate(generator);
   ((DAO) x.get("jobDAO")).put(job);

   print("Job submitted. Watch it in ML Lab → Jobs: when it completes, its Output has the cost of " +
     generator.getCostLabel() + ( DRY_RUN ? ", estimated." : "." ));
   ```

Also update the description of `crawl-core`, so it says what it does now:

```js
"description": "Shared crawl code: a default for every setting, then the crawler and its counts, then a job that runs the generator over the files. The crawl-* scripts set their values and run this one. Don't run it on its own.",
```

What the new code does:

- **It creates the generator** and gives it the crawler that `crawl-core` already set up.
- **`DRY_RUN` defaults to true,** so the generator builds every call but sends none. Lesson 4 turns it off.
- **`costLabel` names the run,** after the script that ran `crawl-core`: `currentScript` is the script you pressed **Run** on, so `crawl-small` gives `dataset/crawl-small`. The cost is reported under that label.
- **It submits the job** with a `put` into `jobDAO`, and returns at once.

Rebuild with `-j`, so the new `crawl-core` replaces the old one:

```bash
./build.sh -Jdemo,vault -jc
```

Then run `crawl-small`. The output ends with:

```
11 files
  .md: 11
Job submitted. Watch it in ML Lab → Jobs: when it completes, its Output has the cost of dataset/crawl-small, estimated.
```

The script ended, but the job may still be running. Open **ML Lab → Jobs**
and open the newest job, a `BatchJob`:

![The crawl-small job in ML Lab → Jobs, Completed, with the cost in Output](images/03-crawl-small-job.png)

- **Status:** `Completed`.
- **Status Msg:** the last file it worked on, `(11 / 11)`.
- **Output:** the cost of the run. Section 6 reads it.

Scroll up, and you'll find the generator's settings inside the job, among
them **Dry Run** and **Cost Label**: the job travelled to the browser with its
delegate.

## 5. Knowing the cost: the LLM stack

### `llmService` is built from decorators

The generator doesn't call a provider such as Claude directly. It calls the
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

It's the same pattern as a DAO with decorators. Each layer is an `LLMService`
that does one thing and passes the call on to its **delegate**:

```
llmService = LoggingLLMService → PMLLMService → ClaudeLLMService
```

- **`LoggingLLMService`** logs each call.
- **`PMLLMService`** measures how long each call takes.
- **`ClaudeLLMService`** is the provider: it sends the call to Claude.

The caller sees only `llmService`, and doesn't know how many layers there are.
A layer can be added, removed or swapped by changing the CSpec, without
touching the code that calls it.

### A dry run

When a call is marked as a dry run, the provider doesn't send it. It builds
the request as for a real call, and answers with an **estimate** instead:

- **Input tokens:** a quarter of the request's characters. A common rule of thumb: a token is about four characters of English or code.
- **Output tokens:** `maxTokens`, the most the reply could be, 2,048 by default. A real reply is usually much shorter, so this is a ceiling.

foam3's providers all do this, so a dry run can't cost money, whatever else is in the stack.
The generator adds up the tokens of every reply in its run, real or
estimated, and its `completeBatches` writes the total to the job's output.

### Add the cost tracker

The generator reports on its own run. foam3 also has a layer that keeps
totals for every call to `llmService`, from any part of the app:
`CostTrackingLLMService`. It totals the tokens by label, and logs the running
total with each call. That's useful when you want to see a run's numbers
grow while it works, or to see what the rest of the app spends.

Add it to the app's stack. Open `journals/services.jrl` in your clone and add:

```js
p({
  "class": "foam.core.boot.CSpec",
  "name": "llmService",
  "description": "foam3's llmService, with CostTrackingLLMService added to the stack: it logs the running total of tokens for each costLabel, sent as the request's agentName.",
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

The tracker totals four kinds of tokens apart, because providers charge them
at different rates: new input, input read from the provider's prompt cache,
input written to it, and output. Section 6 shows what the cache is about.

Rebuild with `-j`, and run `crawl-small` again. While the job runs, or after,
the log has the tracker's running total:

```bash
grep 'CostTrackingLLMService,dataset/crawl-small' /opt/aILab/logs/logs | tail -1
```

The last line holds the total so far for that label, for example
`calls,156,...`. The log keeps the totals since the server started, so a
second run of the same script adds to them; the job's output always has one
run's numbers.

## 6. Read the estimate

Run `crawl-foam3`, wait until its job completes in **ML Lab → Jobs**, and
open it. **Output** has one line:

```
Cost of dataset/crawl-foam3 (dry run, estimate): 6,796 calls, 5,542,899 input tokens, 0 cache read, 0 cache write, at most 13,918,208 output tokens.
```

Your numbers will differ a little, with the foam3 version.

- **6,796 calls** for 4,073 files. Each `.js` file holds one chunk per model, and long Markdown guides give several chunks, so there are more calls than files.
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
counted apart so that, when caching does apply, the job's output shows it,
and the cost can be worked out at the cheaper rate.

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

The new source is one short script, and `crawl-core`, the generator and the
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
- [ ] `crawl-small` prints `11 files` and `Job submitted…`.
- [ ] **ML Lab → Jobs** shows its job as `Completed`, with `Cost of dataset/crawl-small (dry run, estimate): 156 calls, …` in **Output**.
- [ ] The log has `CostTrackingLLMService,dataset/crawl-small (dry run)` lines.
- [ ] `crawl-foam3`'s job reports about 6,800 calls.
- [ ] `crawl-recipes` is listed on **Admin → Scripts**, and its job completes.

Compare with the `lesson-03` tag: `git diff lesson-02 lesson-03`.

## 10. Troubleshooting

See also the [Tips](tips.md) page.

- **The build fails on `FOAMDatasetGenerator`.** Check both files are in `src/com/foamdev/ailab/`, and that `pom.js` lists the companion under `files` with `flags: 'js'`, and the `.java` under `javaFiles`. With `js|java` on the companion, the build generates a second `FOAMDatasetGenerator.java`, which clashes with yours. A Java error names the line in your `.java` file.
- **`crawl-small` fails with an error that names `FOAMDatasetGenerator`.** The build didn't include the class: check `pom.js`, and rebuild.
- **The job's Output is empty.** Your `foam3` is older than this lesson's: run `git submodule update` and rebuild with `-c`.
- **No `CostTrackingLLMService` lines in the log.** The `llmService` entry in `journals/services.jrl` is missing, or the build kept an old copy: rebuild with `-j`.
- **`crawl-recipes` reports 0 files.** FOAM-Recipes isn't next to your clone. Check where it is, and adjust the path in the script.

## Next

[Lesson 4: Generate samples](README.md#roadmap): turn `DRY_RUN` off and make
the calls for real, in a job you can pause and resume, and store the samples.
