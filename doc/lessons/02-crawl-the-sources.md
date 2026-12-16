# Lesson 2: Crawl the sources

The model will learn from FOAM code, so the dataset starts as a list of
source files. In this lesson you build that list inside the app: you run
foam3's file crawler from a script, first on a handful of files, then on all
of foam3, and see how many files that one source holds. 

**What you'll learn:**

- What a crawler is in FOAM, and the settings that decide which files it finds
- How one FOAM model supports more than one language, typically JavaScript and Java, and when to write the Java by hand, using `FileCrawler` as the example
- How to run code on the server from a script: try it out in the UI, then keep it in a journal so it comes back on every build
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

The built-in crawler is the first stage of our ML pipeline. The later stages work
through the list it builds: in lesson 3 a job goes through it file by file,
turning each file into LLM calls, and in lesson 4 those calls are made.

## 2. Crawlers in FOAM

foam3 describes a source of training material with the
[`DataCrawler`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/dataset/DataCrawler.js)
interface. It has two methods:

- `collect` returns the list of items to process, in order. An item is whatever identifies one piece of the data source: a file path, a URL, or a record's id.
- `fetch` returns the payload of one item, which may be text, code or a web page's content. You'll use it in lesson 4, when the generator reads the files.

Each kind of data source gets its own crawler that implements these two
methods. A web crawler, for example, would return URLs from `collect` and a
page's content from `fetch`. A file crawler returns file paths from `collect`
and a file's content from `fetch`.

foam3 comes with one crawler built in, for files:
[`FileCrawler`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/dataset/FileCrawler.java).
It's the one this series uses, and a good starting point if you write a
crawler for the kind of data you work with. Its settings come from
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

`FileCrawler` is interesting not just because the dataset needs it: it's also
a good way into a FOAM topic of its own, how FOAM handles Java code. So before
running it, let's take a closer look.

## 3. Java code in FOAM

### One model, more than one language

A FOAM class is written once, as a model in a `.js` file, and that one model
supports more than one language, typically JavaScript and Java.

- **In the browser,** the model is used as it is: it's already JavaScript. When `foam.CLASS` runs, each part of the model, called an **axiom** in FOAM, such as a property or a method, adds the code that goes with it. A property, for example, gets its default value and announces every change to its value. That is what two-way data binding is built on: a view showing the property updates when the value changes, and the value updates when you edit it in the view. That code is written once, in FOAM, and is the same for every class, so no class repeats it.
- **On the server,** the build generates a Java class from the same model, with the same axioms.

`AbstractFileCrawler.js` is such a model. Here it is, shortened:

```js
foam.CLASS({
  package: 'foam.core.ai.dataset',
  name: 'AbstractFileCrawler',
  abstract: true,
  implements: ['foam.core.ai.dataset.DataCrawler'],

  properties: [
    { class: 'StringArray', name: 'sourcePaths', required: true },
    {
      class: 'StringArray',
      name: 'fileExtensions',
      factory:     function() { return ['.js', '.java', '.md']; },
      javaFactory: `return new String[] { ".js", ".java", ".md" };`
    },
    { class: 'Int',  name: 'maxFiles',    value: 0 },
    { class: 'Long', name: 'maxFileSize', value: 0 }
  ]
});
```

Two details in this model show how one model serves both languages:

- **`factory` and `javaFactory`** on the `fileExtensions` property. Both give the same default, `.js`, `.java` and `.md`: `factory` in JavaScript, for the browser, and `javaFactory` in Java, for the server. Where the two languages need different code, the model holds both, side by side.

  A property can get its default in three ways:

  - **`value`**: a fixed default, such as `0` for `maxFiles`.
  - **`factory`**: a dynamic way to set the default. It's a function, run lazily: only when the property is first read, and only if it hasn't been set.
  - **`expression`**: a function that works the value out from other properties, and runs again whenever one of them changes.

- **`abstract: true`** at the top. It means nothing creates an `AbstractFileCrawler` directly. The model holds the settings, and a subclass does the work: `FileCrawler`, which you'll meet below.

> [!NOTE]
> To find out more about FOAM models and axioms, and how they work, see
> [Understanding FOAM Models](https://github.com/foam-foundation/foam3/blob/development/doc/tutorials/foam-tutorial.md#understanding-foam-models)
> in the FOAM tutorial.

The whole model is about 40 lines. From them, the build generates more than
500 lines of Java.
Almost all of it is boilerplate, the code every class needs and nobody wants
to write by hand:

- a field, a getter and a setter for each property;
- the code that copies and compares objects;
- the code that converts the object to and from JSON. That is how an object crosses the network between the server and the browser.

#### Where to find the Java

The Java the server runs comes from two places in your clone:

| Kind | Where it is | Example |
|---|---|---|
| **Generated** from a model | `build/src/java/`, in the folders of its package | `build/src/java/foam/core/ai/dataset/AbstractFileCrawler.java` |
| **Handwritten** | Where it was written, next to the models | `foam3/src/foam/core/ai/dataset/FileCrawler.java` |

Open the generated file now, to see what you didn't have to write. In your
clone, you'll find it here:

```
build/src/java/foam/core/ai/dataset/AbstractFileCrawler.java
```

Next to it, open the model it was generated from:

```
foam3/src/foam/core/ai/dataset/AbstractFileCrawler.js
```

About 40 lines of model on one side, more than 500 lines of Java on the other.

> [!IMPORTANT]
> Never edit a generated file: the next build writes it again, and your change
> is lost. The code you maintain is everything under `src`, never under
> `build`: the models, and the handwritten Java next to them, such as
> `FileCrawler.java`. To change the generated Java, change the model it comes
> from.

> 🐒 **Curious?** You can step through the server's Java in your IDE, just as
> you step through JavaScript in the browser. Start the server with
> `./build.sh -d` and attach your IDE's debugger to port 8000. For your
> breakpoints to work in both kinds of Java, list both source folders in the
> debugger's settings, the handwritten one first. foam3's
> [Debugging guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/Debugging.md#java-debugging)
> shows the setup for VS Code and IntelliJ IDEA; its
> [Understanding Source File Locations](https://github.com/foam-foundation/foam3/blob/development/doc/guides/Debugging.md#understanding-source-file-locations)
> explains the two folders.

### Your own Java: in the model, or by hand

As you just saw, most of a class's Java is generated from its axioms: the
fields, getters, setters and the rest of the boilerplate. What the axioms
can't generate is the logic that belongs to this class alone, such as what a
method actually does. That Java has two places it can live.

#### Embedded in the model

Small pieces of Java can sit in the model itself,
as strings, right next to the axiom they belong to. You've already seen one:
the `javaFactory` on `AbstractFileCrawler`'s `fileExtensions` property. A
method works the same way, with `javaCode`. The build puts each piece into the
generated class, in the right place. foam3's dataset generator, which you'll
meet in lesson 4, has a method written like this. It keeps at most
`maxPerCategory` files of each kind, so that one kind of file can't crowd out
the others:

```js
{
  name: 'filterBatches_',
  type: 'List',
  args: 'List items',
  javaCode: `
    int max = getMaxPerCategory();
    if ( max <= 0 ) return items;

    Map<String, Integer> counts = new HashMap<>();
    List<String>         result = new ArrayList<>();
    for ( Object obj : items ) {
      String item  = (String) obj;
      String cat   = categoryOf(item);
      int    count = counts.getOrDefault(cat, 0);
      if ( count < max ) {
        result.add(item);
        counts.put(cat, count + 1);
      }
    }
    return result;
  `
}
```

Look at its first line: `getMaxPerCategory()` is a getter the build generated
from the model's `maxPerCategory` property. Embedded Java and generated Java
end up in the same class, so each can use the other.

This keeps the class in one place: the model, its generated Java and the
snippets that adjust it. But your IDE sees each snippet only as a string: no
highlighting, no completion, no errors until the build. That's fine for a few
lines, and awkward for a whole implementation.

#### In a handwritten `.java` file

When a class's logic is bigger, and mostly runs on the server, it's easier to
write it as a plain Java class that extends the generated one. `FileCrawler`
is such a class: all its work is reading the server's disk. Here is the part
you'd expect to write, its two methods:

```java
public class FileCrawler extends AbstractFileCrawler {

  @Override
  public List collect(X x) {
    // walk sourcePaths, keep the files with the right extension and size,
    // sort them, and return their paths
  }

  @Override
  public String fetch(X x, String item) {
    // read the file at that path and return its content
  }
}
```

Your IDE treats it as any Java file, with completion, refactoring and
compile errors as you type. That is why the work lives here, while the
settings stay in the model.

If the class stays on the server and is never sent to the browser, such as a
backend service, you don't need to write any more Java than this. There is
one more step, though: the build has to know about the new file, and it
treats handwritten Java differently from a model. You can see the difference
in the dataset package's
[`pom.js`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/dataset/pom.js),
which lists the two crawler classes in two separate lists:

```js
files: [
  { name: 'AbstractFileCrawler', flags: 'js|java' },  // a model: used in JS, generated in Java
  ...
],
javaFiles: [
  { name: 'FileCrawler' }                              // handwritten: compile the .java as it is
]
```

`files` lists models. `javaFiles` lists handwritten Java, which the build
compiles for the server as it is.

But some objects that are mostly server logic also have to cross the network,
between the server and the browser. Then a handwritten class needs a little
more. To see why, look at how an object crosses.

### Client and server

You saw a service the browser can reach in lesson 1, `credentialDAO`. The
dataset package has one too, the DAO that will hold the training samples from
lesson 4 on. Here is its CSpec, from
`foam3/src/foam/core/ai/dataset/services.jrl`:

```js
p({
  "class": "foam.core.boot.CSpec",
  "name": "datasetDAO",
  "serve": true,                     // the server offers this service over the network

  // CLIENT: the DAO in the browser, which sends each call to the server
  "client": "{\"of\":\"foam.core.ai.dataset.AlpacaSample\"}",

  // SERVER: the DAO on the server, which stores the samples
  "serviceScript": """
    return new foam.dao.EasyDAO.Builder(x)
      .setOf(foam.core.ai.dataset.AlpacaSample.getOwnClassInfo())
      .setJournalType(foam.dao.JournalType.SINGLE_JOURNAL)
      .setJournalName("dataset")
      .build();
  """
})
```

One CSpec gives two DAOs, one on each side:

- **On the server,** the DAO that `serviceScript` builds. It stores the samples in the `dataset` journal. `serviceScript` is one of the three ways a CSpec can create its service; see [lesson 1](01-credentials-and-vault.md#registered-at-startup-created-when-needed) for all three.
- **In the browser,** a small client DAO, described by `client`. It holds nothing itself: each call, such as a `put` or a `select`, goes over the network to the server's DAO. That only works because of `"serve": true`: it makes the server offer its DAO over the network, so the client can call it.

The samples go back and forth as JSON, and each object names its class:

```json
{ "class": "foam.core.ai.dataset.AlpacaSample", "instruction": "...", "output": "..." }
```

The side that receives it looks the class up by that name and creates the
object. So FOAM must be able to do two things with any class that crosses the
network: create an object of it, and write it as JSON under its own name. A
generated class can do both. A handwritten class that crosses needs a few
extra lines.

### What a handwritten class needs to cross the network

Here is `FileCrawler` again, now with those lines:

```java
public class FileCrawler extends AbstractFileCrawler {

  // No-argument constructor: needed so FOAM can create a FileCrawler from JSON
  // Constructor with the context: the better choice when you create one yourself
  public FileCrawler() {}
  public FileCrawler(X x) { super(x); }

  // ClassInfo: needed so FOAM can create a FileCrawler from JSON
  @Override public foam.lang.ClassInfo getClassInfo()    { return foam.lang.ClassInfoImpl.forClass(getClass()); }
  public static foam.lang.ClassInfo    getOwnClassInfo() { return foam.lang.ClassInfoImpl.forClass(FileCrawler.class); }

  // The crawler's work: list the files, then read one
  @Override
  public List collect(X x) { ... }

  @Override
  public String fetch(X x, String item) { ... }
}
```

- **Two constructors.** The no-argument one is a must: FOAM needs it to create a `FileCrawler` from JSON. When you create a `FileCrawler` from your own code, use the one that takes the context, `x`, so the new object gets your context.
- **Two `ClassInfo` methods.** `ClassInfo` is how FOAM knows an object's class at runtime: its name and its properties. These two lines give `FileCrawler` its own `ClassInfo`, so its JSON names `FileCrawler`, and FOAM can create a `FileCrawler` from it.

> [!IMPORTANT]
> **Properties stay in the model.** A handwritten Java class can't add model
> properties. A field added directly in Java isn't a FOAM property, so it isn't
> serialized, and stays internal to the object; plain Java fields are fine
> only for internal state. A property that can be configured, and has to be
> serialized, goes in the model, for example `sourcePaths` and
> `fileExtensions` in `AbstractFileCrawler`.

> 🐒 **Curious?** foam3's guide
> [Writing Java Code in FOAM Classes](https://github.com/foam-foundation/foam3/blob/development/doc/guides/WritingJavaCode.md)
> covers all of this in more detail, including the conventions for Java code
> in FOAM, such as logging with `Loggers.logger(x, this)`.

## 4. Scripts

A **script** is a piece of code stored in the app, which you can run whenever you need it, straight from the app's UI. Scripts are handy for work that has no screen of its own in the application, or doesn't have one yet:

- **Administrative tasks,** such as fixing data or running a one-off import. They're needed now and then, so they don't deserve a screen of their own.
- **Server-side features still in development.** A script can drive the new code directly, to see what it does, before anything in the app calls it.

The crawl in this lesson is the second kind. Nothing in the app calls
`FileCrawler` yet, so we will use a script to drive it.

### Create one in the UI

The simplest way to create a script is from the app's UI. To try it, let's
create a small one that prints the folder the server runs from. Log in as
admin, open **Admin → Scripts**, and press **Create a New Script**. The form that opens has more fields than you need today; fill it in
like this:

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
`/Users/you/github/foam/FOAM-AILab`. `./build.sh` starts the server there, so a
relative path in a script, such as `foam3/doc/fbe`, means a folder inside your
clone. The scripts in this lesson rely on that.

![where-am-i after Run, with the clone's folder in Output](images/02-where-am-i-output.png)

### Three languages

For `where-am-i`, you left **Language** at its default, **BeanShell
(Server)**, so the script ran on the server, in BeanShell. That default is what
this series uses, but the list actually offers more:

| Language | Runs on | What it is |
|---|---|---|
| **BeanShell (Server)** | The server | Java with a few conveniences: types are optional, and FOAM adds helpers such as `runScript`, which you'll use below. The default, and what this series uses. |
| **JShell (Server)** | The server | Java's own interactive shell, part of the JDK: plain Java, with every type spelled out. |
| **Javascript (Client)** | Your browser | JavaScript, run in the browser of whoever presses **Run**. |

In the two server languages, `x` is the server's context, the same `x` you saw
in lesson 1, from which services are found by name, and `print` writes to the
script's output. The crawler reads the server's disk, so the crawl scripts are
BeanShell. To learn more about BeanShell, see the
[BeanShell manual](https://beanshell.github.io/v2/manual/bshmanual2.html).

> 🐒 **Curious?** Tests are scripts too: FOAM's `Test` extends `Script`, so a
> test has the same **Language**, **Code** and **Run**. Client-side tests are
> the **Javascript (Client)** ones; they run in the browser because that is
> where the code they test runs. That also means you can debug them there: run
> one from the app, stop it at a breakpoint, and step through the code it
> tests. See [Run and debug client tests in the browser](tips.md#run-and-debug-client-tests-in-the-browser).

### From the UI to a journal

The UI is the quickest place to try a script: change the code, **Save**,
**Run**, and repeat until it does what you want. But a script created there
doesn't last. It is saved in the runtime journals, which you'll often clean
up during development by adding `-j` to the build, to start again from clean
data. That deletes the script too (see
[Tips](tips.md#-j-asks-before-it-deletes)).

So once a script works, keep it. The running app writes every script you save
to the live journal `/opt/aILab/journals/scripts`. Look at it now:

```bash
cat /opt/aILab/journals/scripts
```

You'll see `where-am-i` as the app stored it:

```js
c({
  id:"where-am-i",
  description:"Prints the folder the server runs from.",
  code:
"""print(System.getProperty("user.dir"));
""",
  lastModifiedBy:42,
  lastModified:1796827929344
})
```

To keep a script, copy its entry into a journal file in the repository, like
the menus in lesson 0 and the credential in lesson 1. For scripts, that file
is `journals/scripts.jrl`. Create it now:

1. In your clone, open the `journals` folder, for example `~/github/FOAM-AILab/journals`. It's the folder that already holds your `menus.jrl` and `credentials.jrl`.
2. Create a new file in it named `scripts.jrl`, so its full path is `journals/scripts.jrl` in your clone.
3. Copy the `where-am-i` entry into it, with two changes:
   - **Change `c(` to `p(`.** The app writes `c` when it saves a new object, and `p` when it saves a change to one. `p` means "put": if an object with that id already exists, the entry is merged into it, so entries add up. That's what the journals in the repository rely on, as in every `.jrl` file so far, so use `p` there.
   - **Leave out `lastModifiedBy` and `lastModified`.** They record who saved the script and when, which means nothing in the repository.

`journals/scripts.jrl` now holds:

```js
p({
  id:"where-am-i",
  description:"Prints the folder the server runs from.",
  code:
"""print(System.getProperty("user.dir"));
"""
})
```

Now rebuild with `-j`, which deletes the runtime journals:

```bash
./build.sh -Jdemo,vault -jc
```

Open **Admin → Scripts**: `where-am-i` is still there. The runtime journal
is gone, but the build merged your `journals/scripts.jrl` into the app's
`scripts` journal, so the script comes back on every build.

> [!IMPORTANT]
> The app has two kinds of journals:
>
> - **Static journals,** the `.jrl` files in the repository, such as `journals/scripts.jrl`. They are part of the build, and every build brings their entries back.
> - **Runtime journals,** in `/opt/aILab/journals`. They hold everything entered while the app runs.
>
> Copy an entry from a runtime journal into a static one only when you want it
> in every build, such as a script, a menu or a credential. Everything else
> stays runtime data.


## 5. Scripts in a journal

In the previous section, you created a simple script in the UI, the quick way
to try something out while you develop, and then copied it into
`journals/scripts.jrl` to keep it. This section starts from the other end:
two scripts written ahead of time, which crawl the sources for the dataset.
They go straight into `journals/scripts.jrl`, in place of `where-am-i`, which
has done its job:

1. Open `journals/scripts.jrl` in your clone.
2. Delete the `where-am-i` entry.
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
      throw new RuntimeException("crawl-core needs SOURCE_PATHS, the folders to crawl, so it cannot run on its own. Run crawl-small instead, or another crawl-* script that sets SOURCE_PATHS and then runs crawl-core.");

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

### Two scripts, two jobs

The file holds two scripts, and each has a different job:

- **`crawl-core`** holds the crawl itself: it creates a `FileCrawler`, gives it its settings, calls `collect`, and prints the total and a count per extension. It doesn't know what to crawl.
- **`crawl-small`** only says what to crawl, here foam3's
  [FOAM by Example](https://github.com/foam-foundation/foam3/tree/development/doc/fbe)
  guides, and then embeds `crawl-core` with `runScript`. It doesn't know how to crawl.

### Reading `crawl-core`

Read `crawl-core` from the top. It does five things:

1. **Checks `SOURCE_PATHS`.** Without folders to crawl there is nothing to do, so it stops with an error that says what's missing.
2. **Fills in the defaults** for the settings the calling script left out (more on this below).
3. **Creates the crawler and gives it its settings,** with `setSourcePaths`, `setFileExtensions` and the others. These are the setters the build generated from `AbstractFileCrawler`'s properties, in section 3.
4. **Calls `collect`,** which returns the list of file paths.
5. **Counts the paths per extension, and prints** the total and the counts. `print` writes to the script's output.

### Embedding one script in another

`crawl-small` is two lines, and the second one does the work:

```java
runScript("crawl-core");
```

This is a feature of FOAM's scripts that many FOAM developers don't know
about. `runScript` finds the script with that id, here `crawl-core`, and runs
its code inside the script that called it, in the same BeanShell interpreter.
It's as if the code of `crawl-core` were pasted at that line of
`crawl-small`. That is what **embedding** means.

Because both run in one interpreter, they share their variables:

- **The caller passes values in** by setting variables before `runScript`. `crawl-small` sets `SOURCE_PATHS`, and `crawl-core` reads it. The variables act like a function's parameters, without having to declare any.
- **The embedded script can give a default** to any variable the caller didn't set. In BeanShell, a variable that was never set is `void`, so

  ```java
  if ( MAX_FILES == void ) MAX_FILES = 0;
  ```

  means "if the calling script didn't set `MAX_FILES`, use 0". A caller sets only what it wants to change, and leaves the rest to `crawl-core`.
- **A value without a sensible default is required.** `SOURCE_PATHS` is one: there is no folder that is right for everyone. So `crawl-core` checks it first, and stops with an error if the caller didn't set it.
- **Values come back out, too.** Variables that `crawl-core` sets, such as `items`, the list of paths, are still there in `crawl-small` after `runScript` returns, so a caller could go on to use them.

`runScript` exists only for BeanShell scripts: FOAM adds it when it sets up
the BeanShell interpreter, in
[`Script.js`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/script/Script.js).
JShell and JavaScript scripts don't have it.

### Start simple, then grow

Why split the crawl at all, rather than write one script? Because the crawl
is written once, in `crawl-core`, and each `crawl-*` script is a few lines
that say what to crawl. A new crawl is a new short script, and a change to how
the crawl works is made in one place.

That matters right away. Today `crawl-core` is the simplest thing that works:
it crawls directly, in one go, and prints. For 11 files, that's fine. In
lesson 3 it won't be: `crawl-core` will start a job instead, which runs in
the background and shows its progress. Only `crawl-core` changes; `crawl-small`, and
any other `crawl-*` script you write, stays exactly as it is.

The series works this way throughout: start with the simplest version that
works, see where it falls short, and improve it one step at a time.

## 6. Run `crawl-small`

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
java.lang.RuntimeException: crawl-core needs SOURCE_PATHS, the folders to crawl, so it cannot run on its own. ...
```

The lines below it are the stack trace, where the error happened; the first
line is the one to read.

## 7. Change a setting

The FOAM by Example folder holds one more file, `flows.jrl`. The crawler
skipped it: `.jrl` isn't in the default extensions. Try adding it, in
`crawl-small` only. This is a quick experiment, so make it in the UI, as you
did with `where-am-i`:

1. Open **Admin → Scripts → `crawl-small`**.
2. Click **Edit**, at the top right.
3. In **Code**, set `FILE_EXTENSIONS` before `runScript`:

   ```java
   String[] SOURCE_PATHS    = new String[] { "foam3/doc/fbe" };
   String[] FILE_EXTENSIONS = new String[] { ".js", ".java", ".md", ".jrl" };

   runScript("crawl-core");
   ```

4. **Save**, then **Run**:

   ```
   12 files
     .jrl: 1
     .md: 11
   ```

`crawl-core` didn't change. It saw that `FILE_EXTENSIONS` was set and kept
it; `MAX_FILE_SIZE` and `MAX_FILES` weren't set, so it used its defaults.

Your change went to the runtime journal, not to `journals/scripts.jrl`. The
next build with `-j` brings back `crawl-small` as the repository has it, with
the default extensions, so its numbers match the rest of the lesson.

## 8. Widen the crawl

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

Rebuild with `-j`, which also brings back `crawl-small` with the default
extensions:

```bash
./build.sh -Jdemo,vault -jc
```

**Admin → Scripts** now lists all three crawl scripts: `crawl-core`,
`crawl-small` and `crawl-foam3`. Run `crawl-foam3`. The count jumps from 11 to about 4,000, most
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

## 9. The problem for the next lesson

About 4,000 files. In lesson 4, each one becomes at least one call to an LLM,
and with a paid API, each call costs money. Picture `crawl-core` looping over
the list and calling the LLM for each file:

- **It can't pause.** Once started, it runs until it ends or fails.
- **It can't resume.** If the server stops at file 2,000, the next run starts again at file 1, and pays again for the first 2,000.
- **You can't see where it is.** The output appears only when the script ends.

FOAM has jobs for exactly this kind of work. In lesson 3, `crawl-core` will
start a job instead of crawling directly, and find out what the LLM calls will
cost before any are made. Pause, resume and checkpoints follow in lesson 4,
where the calls are real.
The `crawl-*` scripts stay as they are, and a new one adds a second source,
FOAM-Recipes.

## 10. Checkpoint

- [ ] `journals/scripts.jrl` holds `crawl-core`, `crawl-small` and `crawl-foam3`, and all three are listed on **Admin → Scripts** after a build.
- [ ] `crawl-small` prints `11 files`.
- [ ] The server log has a `FileCrawler,foam3/doc/fbe,11` line.
- [ ] `crawl-core` on its own stops with the `crawl-core needs SOURCE_PATHS` error.
- [ ] `crawl-foam3` prints about 4,000 files, and the log shows a line for `foam3/src`, `foam3/doc` and `TOTAL`.

Compare with the `lesson-02` tag: `git diff lesson-01 lesson-02`.

## 11. Troubleshooting

See also the [Tips](tips.md) page.

- **The scripts aren't listed.** Check the file is `journals/scripts.jrl`, then build again with `-j`.
- **A script prints `0 files`.** The path is wrong, or the server didn't start from your clone. The log has a `Not a directory, skipping` warning with the path it tried. Run `where-am-i` again to see where the server runs from.
- **A script fails with a BeanShell error after you edited it.** Look for a missing `;` or a quote that isn't closed. The error names the line.
- **No `FileCrawler` lines in the log.** Your `foam3` is older than this lesson's: run `git submodule update` and rebuild with `-c`.

## Next

[Lesson 3: Make it a job, and know the cost](README.md#roadmap): run the
crawl as a background job, and find out what the LLM calls will cost before
spending anything.
