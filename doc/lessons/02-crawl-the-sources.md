# Lesson 2: Crawl the sources

The model will learn from FOAM code, so the dataset starts as a list of
source files. In this lesson you build that list inside the app: you run
foam3's file crawler from a script, first on a handful of files, then on all
of foam3, and see how many files that one source holds. 

**What you'll learn:**

- What a crawler is in FOAM, and the settings that decide which files it finds
- How a FOAM class can keep its properties in a model and its logic in a handwritten Java class, using `FileCrawler` as the example
- How to run code on the server from a script: try it out on the screen, then keep it in a journal so it comes back on every build
- How to embed one script in another with `runScript`, so the common logic is written once and each script sets only what's different

**Before you start:**

- Finish [lesson 1](01-credentials-and-vault.md).

**Starting point:** the `lesson-01` tag. **End state:** the `lesson-02` tag.

## 0. Getting ready

### Your starting point

This lesson starts where lesson 1 ended. Pick the way you're following the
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

3. **You start clean from the finished lesson 1.** Clone your fork, fetch the tags from the original repository, and check out the `lesson-01` tag:

   ```bash
   git clone --recurse-submodules git@github.com:<your-account>/FOAM-AILab.git
   cd FOAM-AILab
   git remote add original git@github.com:foam-foundation/FOAM-AILab.git
   git fetch original --tags
   git checkout lesson-01
   git submodule update
   ```

`git tag` now lists `lesson-02`.

### Update FOAM

This lesson uses a newer FOAM than lesson 1. Update the `foam3` folder to the
version in the `lesson-02` tag:

```bash
git checkout lesson-02 -- foam3
git submodule update
```

Only `foam3` changes; your own files stay as they are. Then build:

```bash
./build.sh -Jdemo,vault -jc
```

## 1. The problem: what will the model learn from?

Any pipeline that learns from data, whether files, web pages or records in a
database, starts the same way: before anything is generated, it needs to know
what to read. The data is usually spread out, over many folders, pages or
tables, and comes in several kinds.

This series happens to learn from FOAM's own code: a training sample starts
from a piece of real FOAM code (lesson 0). So our files are foam3's, and foam3
alone has thousands, in many folders: models in `.js`, Java classes, Markdown
guides, journals.

Finding them is the job of a **crawler**: a driver that walks over a data
source and lists what is in it. foam3 has one built in for files, which is
what this series needs; a crawler for web pages or a database works the same
way.

The crawler is the first stage of our ML pipeline. The later stages work
through the list it builds: in lesson 3 a job goes through it file by file,
and in lesson 4 the generator reads each file and sends it to an LLM.

## 2. Crawlers in FOAM

foam3 describes a source of training material with the
[`DataCrawler`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/dataset/DataCrawler.js)
interface. It has two methods:

- `collect` returns the list of items to process, in order. For files, an item is a path.
- `fetch` returns the text of one item. You'll use it in lesson 4, when the generator reads the files.

Each kind of data source gets its own crawler that implements these two
methods. A web crawler, for example, would return URLs from `collect` and a
page's text from `fetch`. For files, foam3 has
[`FileCrawler`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/dataset/FileCrawler.java).
Its settings come from
[`AbstractFileCrawler`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/dataset/AbstractFileCrawler.js):

| Setting | What it does | Default |
|---|---|---|
| `sourcePaths` | The folders to walk, including every folder inside them | none: you must set it |
| `fileExtensions` | Only files with these endings are listed | `.js`, `.java`, `.md` |
| `maxFiles` | Stop after this many files; 0 means no limit | 0 |
| `maxFileSize` | Skip files larger than this many bytes; 0 means no limit | 0 |

The crawler is part of foam3's dataset package, which the build includes
only with the `ml` flag. You turned that flag on in lesson 0, so it's already
in your app.

### A modeled base, a handwritten Java class

Look at how `FileCrawler` is built, because it is a good example of a pattern
you'll meet often in FOAM. It is split over two files:

- **`AbstractFileCrawler.js`** is a FOAM model. It declares the settings above as properties, and is marked `abstract`, so nothing creates it directly. The build generates its Java class, with the getters and setters, from the model.
- **`FileCrawler.java`** is plain, handwritten Java. It extends the generated `AbstractFileCrawler` and holds the actual work: walking the folders, filtering, sorting. Written as a `.java` file, it gets everything your IDE offers, such as completion and refactoring.

The dataset package's
[`pom.js`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/dataset/pom.js)
lists `AbstractFileCrawler` under `files`, so the build generates it, and
`FileCrawler` under `javaFiles`, so the build compiles the handwritten Java.
`FileCrawler.java` also has a few lines every handwritten FOAM class needs:
two constructors and two `ClassInfo` methods, so FOAM can identify the class
at runtime. The properties stay in the model, not in the Java.

foam3's guide
[Writing Java Code in FOAM Classes](https://github.com/foam-foundation/foam3/blob/development/doc/guides/WritingJavaCode.md)
describes this pattern, and when to choose it over `javaCode` written inside
the model. There is a third file, `FileCrawler.js`, which is almost empty;
lesson 3 shows why it's needed.

`FileCrawler` runs on the server: it reads the server's disk. So to try it,
you need a way to run code on the server. That is what scripts are for.

## 3. Scripts

A **script** is a piece of code stored in the app and run when you press
**Run**. Scripts are how you try things out on a running server, and how an
app keeps small tasks ready to run, such as a crawl.

### Create one on the screen

As admin, open **Admin → Scripts** and press **Create a New Script**. The
form has more fields than you need today:

- **Id:** the script's name, used to find it. Type `where-am-i`.
- **Enabled:** a disabled script can't be run. Leave it ticked.
- **Description:** what the script does, shown in the list. Type `Prints the folder the server runs from`.
- **Priority**, **Notify** and **Agency Name:** when and how the script runs, and whether you get a notification when it ends. Leave the defaults.
- **Language:** see below. Leave **BeanShell (Server)**.
- **Code:** type

  ```java
  print(System.getProperty("user.dir"));
  ```

![The Create a New Script form, filled in for where-am-i](images/02-create-script.png)

Press **Save**, then **Run**, and confirm. The output shows the folder the
server runs from: your clone of FOAM-AILab, for example
`/Users/you/github/FOAM-AILab`. `./build.sh` starts the server there, so a
relative path in a script, such as `foam3/doc/fbe`, means a folder inside your
clone. The scripts in this lesson rely on that.

![where-am-i after Run, with the clone's folder in Output](images/02-where-am-i-output.png)

### Three languages

The **Language** list offers three:

| Language | Runs on | What it is |
|---|---|---|
| **BeanShell (Server)** | The server | Java with a few conveniences: types are optional, and FOAM adds helpers such as `runScript`, which you'll use below. The default, and what this series uses. |
| **JShell (Server)** | The server | Java's own interactive shell, part of the JDK: plain Java, with every type spelled out. |
| **Javascript (Client)** | Your browser | JavaScript, run in the browser of whoever presses **Run**. |

In the two server languages, `x` is the server's context, the same `x` you saw
in lesson 1, from which services are found by name, and `print` writes to the
script's output. The crawler reads the server's disk, so the crawl scripts are
BeanShell.

> 🐒 **Curious?** Tests are scripts too: FOAM's `Test` extends `Script`, so a
> test has the same **Language**, **Code** and **Run**. Client-side tests are
> the **Javascript (Client)** ones; they run in the browser because that is
> where the code they test runs. That also means you can debug them there: run
> one from the app, stop it at a breakpoint, and step through the code it
> tests. See [Run and debug client tests in the browser](tips.md#run-and-debug-client-tests-in-the-browser).

### From the screen to a journal

The screen is the quickest place to try a script: change the code, **Save**,
**Run**, and repeat until it does what you want. But a script created there
doesn't last. It is saved in the runtime journals, and `-j` deletes those
(see [Tips](tips.md#-j-asks-before-it-deletes)).

So once a script works, keep it. The running app writes every script you save
to the live journal `/opt/aILab/journals/scripts`, one `p({...})` line per
save. Look at it now:

```bash
tail -n 1 /opt/aILab/journals/scripts
```

That line is `where-am-i` as the app stored it. To keep a script, copy its
latest line into a journal file in the repository, like the menus in lesson 0
and the credential in lesson 1. You can leave out fields that only record a
run, such as `lastRun`, `lastDuration` and `output`.

To see the difference, rebuild with `./build.sh -Jdemo,vault -jc` and open
**Admin → Scripts** again: `where-am-i` is gone, because it was only in the
runtime journal. The crawl scripts below live in the repository, so they come
back on every build.

## 4. Scripts in a journal

The app keeps its scripts in `journals/scripts.jrl`. The build merges it with
foam3's own scripts into one `scripts` journal, so the scripts come back on
every build.

1. In your clone, open the `journals` folder.
2. Create a new file named `scripts.jrl`.
3. Copy the lines below into it, and save the file.

```js
// Crawl scripts. They appear on Admin → Scripts and run with the Run button.
// Each crawl-* script sets the paths and limits it wants, then runs crawl-core.
// Paths are relative to the clone: the server runs from there.

p({
  "class": "foam.core.script.Script",
  "id": "crawl-core",
  "description": "Shared crawl code: a default for every setting, then the crawler and its counts. The crawl-* scripts set their values and run this one. Don't run it on its own.",
  "code": """
    import foam.core.ai.dataset.FileCrawler;

    if ( SOURCE_PATHS == void )
      throw new RuntimeException("crawl-core needs SOURCE_PATHS, the folders to crawl, so it can't run on its own. Run crawl-small instead, or another crawl-* script that sets SOURCE_PATHS and then runs crawl-core.");

    // A default for every setting the calling script left out.
    if ( FILE_EXTENSIONS == void ) FILE_EXTENSIONS = new String[] { ".js", ".java", ".md" };
    if ( MAX_FILE_SIZE   == void ) MAX_FILE_SIZE   = 0L; // bytes; 0 = no limit
    if ( MAX_FILES       == void ) MAX_FILES       = 0;  // 0 = no limit

    FileCrawler crawler = new FileCrawler(x);
    crawler.setSourcePaths(SOURCE_PATHS);
    crawler.setFileExtensions(FILE_EXTENSIONS);
    crawler.setMaxFileSize(MAX_FILE_SIZE);
    crawler.setMaxFiles(MAX_FILES);

    List items = crawler.collect(x);

    // Count the files per extension.
    Map counts = new TreeMap();
    for ( String item : items ) {
      String ext   = item.substring(item.lastIndexOf('.'));
      Integer seen = counts.get(ext);
      counts.put(ext, seen == null ? 1 : seen + 1);
    }

    print(items.size() + " files");
    for ( String ext : counts.keySet() ) print("  " + ext + ": " + counts.get(ext));
  """
})

p({
  "class": "foam.core.script.Script",
  "id": "crawl-small",
  "description": "A small crawl: foam3's FOAM by Example guides (foam3/doc/fbe).",
  "code": """
    String[] SOURCE_PATHS = new String[] { "foam3/doc/fbe" };

    runScript("crawl-core");
  """
})
```

There are two scripts, with two different jobs:

- **`crawl-core`** holds the crawl itself: it creates a `FileCrawler`, gives it its settings, calls `collect`, and prints the total and a count per extension.
- **`crawl-small`** only says what to crawl, here foam3's
  [FOAM by Example](https://github.com/foam-foundation/foam3/tree/development/doc/fbe)
  guides, and then runs `crawl-core` with `runScript`.

`runScript("crawl-core")` runs the code of `crawl-core` as if it were written
at that point in `crawl-small`. So `crawl-core` sees the variables
`crawl-small` set. For every setting the caller left out, `crawl-core` uses a
default: in BeanShell, a variable that was never set is `void`, so

```java
if ( MAX_FILES == void ) MAX_FILES = 0;
```

means "if the calling script didn't set `MAX_FILES`, use 0". `SOURCE_PATHS`
has no sensible default, so `crawl-core` stops with an error instead.

This split is the point of the lesson. The crawl is written once, in
`crawl-core`. Each `crawl-*` script is a few lines that say what to crawl. A
new crawl is a new short script, and a change to the crawl is made in one
place: in lesson 3, `crawl-core` will start a job instead of crawling
directly, and the `crawl-*` scripts won't change at all.

> 🐒 **Curious?** `runScript` is how foam3 runs BeanShell scripts that call
> other scripts: it finds the script by its id and runs its code in the same
> interpreter. See
> [`Script.js`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/script/Script.js).

## 5. Run `crawl-small`

Rebuild:

```bash
./build.sh -Jdemo,vault -jc
```

Open **Admin → Scripts**. Both scripts are listed, with their descriptions.
Open `crawl-small`, press **Run** and confirm. The output:

```
11 files
  .md: 11
```

![crawl-small after Run, with 11 files in Output](images/02-crawl-small-output.png)

The FOAM by Example folder holds 11 Markdown guides, and the crawler found
all of them.

The crawler also writes to the server log, one line per folder it walked.
Look for it as in lesson 1:

```bash
grep 'FileCrawler' /opt/aILab/logs/logs | tail -3
```

The line ends with `FileCrawler,foam3/doc/fbe,11`. The same line appears in
the terminal where the server runs.

Now run `crawl-core` on its own. It stops with an error, and the first line
of the output explains why:

```
java.lang.RuntimeException: crawl-core needs SOURCE_PATHS, the folders to crawl, so it can't run on its own. ...
```

The lines below it are the stack trace, where the error happened; the first
line is the one to read.

## 6. Change a setting

The FOAM by Example folder holds one more file, `flows.jrl`. The crawler
skipped it: `.jrl` isn't in the default extensions. Add it in `crawl-small`
only, by setting `FILE_EXTENSIONS` before `runScript`:

```java
String[] SOURCE_PATHS    = new String[] { "foam3/doc/fbe" };
String[] FILE_EXTENSIONS = new String[] { ".js", ".java", ".md", ".jrl" };

runScript("crawl-core");
```

Rebuild and run `crawl-small` again:

```
12 files
  .jrl: 1
  .md: 11
```

`crawl-core` didn't change. It saw that `FILE_EXTENSIONS` was set and kept
it; `MAX_FILE_SIZE` and `MAX_FILES` weren't set, so it used its defaults.

Put `crawl-small` back to the default extensions before you continue, so its
numbers match the rest of the lesson.

## 7. Widen the crawl

Time to see the real size. Add a third script to `journals/scripts.jrl`,
`crawl-foam3`, that crawls foam3's source and its documentation. Write it
yourself, following `crawl-small`:

- **Id:** `crawl-foam3`
- **Description:** `All of foam3: its source (foam3/src) and its documentation (foam3/doc).`
- **Code:** set `SOURCE_PATHS` to both folders, then run `crawl-core`.

<details>
<summary>Show the script</summary>

```js
p({
  "class": "foam.core.script.Script",
  "id": "crawl-foam3",
  "description": "All of foam3: its source (foam3/src) and its documentation (foam3/doc).",
  "code": """
    String[] SOURCE_PATHS = new String[] { "foam3/src", "foam3/doc" };

    runScript("crawl-core");
  """
})
```

</details>

Rebuild. **Admin → Scripts** now lists all three crawl scripts:

![The Scripts screen with crawl-core, crawl-small and crawl-foam3](images/02-scripts-list.png)

Run `crawl-foam3`. The count jumps from 11 to about 4,000, most
of them `.js` files. The exact number depends on your foam3 version.

The log now has a line for each folder, and a total:

```bash
grep 'FileCrawler' /opt/aILab/logs/logs | tail -3
```

```
...FileCrawler,foam3/src,3947
...FileCrawler,foam3/doc,113
...FileCrawler,TOTAL,4060
```

A few of these files are very large. Skip anything over 100 KB by adding one
line to `crawl-foam3`:

```java
long MAX_FILE_SIZE = 100000L; // 100 KB
```

Run it again, and a handful of files drop out. Big generated or bundled files
aren't good training material, and lesson 4 will be glad to skip them.

## 8. The problem for the next lesson

About 4,000 files. In lesson 4, each one becomes at least one call to an LLM,
and with a paid API, each call costs money. Picture `crawl-core` looping over
the list and calling the LLM for each file:

- **It can't pause.** Once started, it runs until it ends or fails.
- **It can't resume.** If the server stops at file 2,000, the next run starts again at file 1, and pays again for the first 2,000.
- **You can't see where it is.** The output appears only when the script ends.

FOAM has jobs for exactly this kind of work. In lesson 3, `crawl-core` will
start a job instead of crawling directly, with checkpoints, pause and resume.
The `crawl-*` scripts stay as they are, and a new one adds a second source,
FOAM-Recipes.

## 9. Checkpoint

- [ ] `journals/scripts.jrl` holds `crawl-core`, `crawl-small` and `crawl-foam3`, and all three are listed on **Admin → Scripts** after a build.
- [ ] `crawl-small` prints `11 files`.
- [ ] The server log has a `FileCrawler,foam3/doc/fbe,11` line.
- [ ] `crawl-core` on its own stops with the `crawl-core needs SOURCE_PATHS` error.
- [ ] `crawl-foam3` prints about 4,000 files, and the log shows a line for `foam3/src`, `foam3/doc` and `TOTAL`.

Compare with the `lesson-02` tag: `git diff lesson-01 lesson-02`.

## 10. Troubleshooting

See also the [Tips](tips.md) page.

- **The scripts aren't listed.** Check the file is `journals/scripts.jrl`, then build again with `-j`.
- **A script prints `0 files`.** The path is wrong, or the server didn't start from your clone. The log has a `Not a directory, skipping` warning with the path it tried. Run `where-am-i` again to see where the server runs from.
- **A script fails with a BeanShell error after you edited it.** Look for a missing `;` or a quote that isn't closed. The error names the line.
- **No `FileCrawler` lines in the log.** Your `foam3` is older than this lesson's: run `git submodule update` and rebuild with `-c`.

## Next

[Lesson 3: Make it a job](README.md#roadmap): run the crawl in the
background, with pause, resume and checkpoints.
