# Tips

Short, practical tips for working on FOAM-AILab, collected as the lessons go.
Each lesson links here instead of repeating them.

## Browser

- **Not seeing your change? Hard reload.** <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> on a Mac, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> on Windows and Linux. The browser keeps copies of the app's files, and a normal reload may still show the old ones. Do it after every build.
- **Find a row in a table quickly.** Click the search box above the table and choose **Full-Text Search**. That puts `TEXT:` in the box; type part of what you're looking for after it, such as `crawl`, and the table shows only the rows that match (lesson 3).

## Building

### The usual build

```bash
./build.sh -Jdemo,vault -jc
```

- `-Jdemo,vault` adds the journals in `deployment/demo`, such as the demo user, and foam3's `vault` deployment, the development vault (lesson 1).
- `-j` deletes the runtime journals, so you start from clean data (see below).
- `-c` cleans the generated code before building.

Leave out `-j` when you want to keep what you entered in the app.

### `-j` asks before it deletes

`-j` deletes everything entered while the app ran: the runtime journals, and
also stored files and documents. So the build asks first:

- `y`: delete
- `n`: keep the journals and continue the build
- `b`: back up, then delete. `b:name` backs up to a directory with that name.

From lesson 4 on, your dataset lives in the runtime journals. Answer `b` if
there's any chance you'll want it back.

### Avoid `-y`

`-y` answers the `-j` question for you: yes, delete, with no backup. Many FOAM
projects use `-jc -y` out of habit. Avoid it once your data matters.

### A build that behaves strangely

If a build still shows old classes after `-c`, or fails in a way that makes no
sense, remove all build output and rebuild:

```bash
./build.sh -XcleanAll -o
./build.sh -Jdemo,vault -jc
```

`-XcleanAll` removes `build/` and the app's `lib/`. `-o` only builds, without
starting the server.

### Turning a feature on for one build

`--flags:` sets a flag for one build, such as `./build.sh -Jdemo,vault -jc --flags:ml`.
To turn a feature on for good, set it in the root `pom.js` with `setFlags`
instead (lesson 0). Write flag lists without spaces, or the build fails with
`foam: malformed flags`.

### A handwritten Java class with a client companion

A handwritten `.java` class that also has a client companion, such as
`FOAMDatasetGenerator` (lesson 3), is listed twice in its `pom.js`:

```js
files: [
  { name: 'FOAMDatasetGenerator', flags: 'js' }
],
javaFiles: [
  { name: 'FOAMDatasetGenerator' }
]
```

Give the companion `flags: 'js'` only. With `js|java`, the build also
generates a `FOAMDatasetGenerator.java` from the companion, which clashes
with your handwritten one, and the build fails.

## Tests and debugging

### Run and debug client tests in the browser

Client tests are JavaScript, and run in a browser. You can run them from the
app and debug them with the browser's developer tools, which makes a quick
loop for test-driven development: write the test, watch it fail, change the
code, run it again.

1. Build with the test flag, which adds the tests to the app:

   ```bash
   ./build.sh -Jdemo,vault -jc --flags:test
   ```

2. As admin, open **Admin → Tests**. Run a single test with its **Run** button, or all client tests with **Run Client**. **Run Failed Client** runs only those that failed last time.
3. To stop inside a test, open the developer tools (<kbd>Cmd</kbd>+<kbd>Option</kbd>+<kbd>I</kbd> on a Mac, <kbd>F12</kbd> on Windows and Linux), find the test's file or the code it tests in **Sources** (<kbd>Cmd</kbd>/<kbd>Ctrl</kbd>+<kbd>P</kbd> searches by file name), and set a breakpoint. Run the test again, and the browser stops there. A `debugger;` line in the code does the same.
4. To skip the rebuild between runs, add `-l` (live reload) to the build: `./build.sh -Jdemo,vault -jc -l --flags:test`. Save a change to a `.js` file and the open page picks it up, so you can press **Run** again straight away, with no rebuild and no page reload. Live reload covers `.js` files only; a change to Java code still needs a rebuild. See foam3's [Live Reload guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/LiveReload.md).

From the command line, `./build.sh client-tests` runs all client tests in a
hidden browser, and `./build.sh client-tests:MyTest` only the one with that id.
Add `--test-headed` to watch them in a visible browser; the app stays open
afterwards, so you can look at the results and debug from there.

Run server tests with `./build.sh server-tests`, not from the app: running all
of them from **Admin → Tests** can make the page unresponsive. See foam3's
[Testing guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/Testing.md).

### Debug the server's Java in your IDE

You can step through the server's Java with your IDE's debugger, the way you
step through JavaScript in the browser.

1. Start the server in debug mode:

   ```bash
   ./build.sh -Jdemo,vault -jc -d
   ```

   `-d` opens port 8000 for a debugger, and compiles the Java with everything the debugger needs to show local variables. `-D9005` uses another port.

2. In your IDE, attach a remote debugger to `localhost` and that port.
3. List both source folders in the debugger's settings, handwritten first:
   - the handwritten Java, next to the models: `src` and `foam3/src`;
   - the Java the build generates from the models: `build/src/java`.

   With both, breakpoints work in your own Java, in foam3's, and in the generated classes.

4. Set a breakpoint, then do whatever runs that code, such as running a script. The server stops there.

foam3's [Debugging guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/Debugging.md#java-debugging)
has the exact setup for VS Code and IntelliJ IDEA.

## DAOs

### Changing a stored object

Treat the objects a DAO returns as immutable. To update one, find it, clone
it, change the clone, and put it back (lesson 3):

```java
Job job = (Job) jobDAO.find(id);   // the current version, with others' changes
job = (Job) job.fclone();          // what find returns is frozen: clone it first
job.setStatusMsg("halfway");
jobDAO.put(job);
```

- **Find first, by its primary key,** usually `id`, rather than putting back an object you kept from earlier: someone may have changed the stored one since, and your `put` would undo their change.
- **In Java, skipping `fclone()` fails:** the setter throws, because the object is frozen.
- **In JavaScript, it doesn't fail, which is worse:** a browser DAO can hand back the very object it stores, so a setter changes it with no `put` and no update event. Clone it with `clone()` first.

## Markdown flows

A Markdown flow is a `.md` file that starts with a `<flow .../>` tag. The build
turns it into a page in the app (lesson 0).

- **Change the text without a rebuild.** In development mode, edit the `.md` file and reload the browser.
- **Changing the `<flow>` tag needs a rebuild**, for example a new `spid` or `accessLevel`.
- **Set `spid="aILab"`** in the tag. Without it, users other than admin see an empty page (see the [SPID guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/SPID.md)).
- **Write each list item on one line.** FOAM's Markdown view doesn't yet continue a list item onto the next line.

## Secrets

Your keys live in the vault file, `/opt/aILab/var/dev-secrets.env` (lesson 1).

- **Copy files with the terminal, not Finder.** Finder hides endings such as `.template`, so a copy made there may still be called `dev-secrets.env.template`, and the vault won't find it.
- **Keep the file readable only by you:** `chmod 600 /opt/aILab/var/dev-secrets.env`.
- **A key you change is used on the next call.** The vault reads the file each time, so there's no need to rebuild or restart.
- **A provider says your key is invalid?** Check the log for `Vault not found`. If the build left out the `vault` deployment, the credential sends its alias instead of the key. Build with `-Jdemo,vault`.

## Git

### Getting a new lesson

Lessons are tagged in the original repository, `foam-foundation/FOAM-AILab`.
Whenever a new lesson is out, get its tag. How depends on the way you're
following the series:

1. **You forked the repository and work in your fork** (the recommended way). A fork has only the tags that existed when you forked it. Add the original repository once, under the name `original`, then fetch its tags:

   ```bash
   git remote add original git@github.com:foam-foundation/FOAM-AILab.git
   git fetch original --tags
   ```

   Next time, only `git fetch original --tags` is needed.

2. **You cloned `foam-foundation/FOAM-AILab` directly and work in that clone.** This works, but isn't recommended: you can't push to the original repository, so your work stays local. `origin` already is the original repository, so fetch from it:

   ```bash
   git fetch origin --tags
   ```

3. **You start clean from the previous lesson's tag.** Clone your fork (fork the repository on GitHub first if you haven't), fetch the tags from the original repository, and check out that tag, for example `lesson-00`:

   ```bash
   git clone --recurse-submodules git@github.com:<your-account>/FOAM-AILab.git
   cd FOAM-AILab
   git remote add original git@github.com:foam-foundation/FOAM-AILab.git
   git fetch original --tags
   git checkout lesson-00
   git submodule update
   ```

`git tag` lists the tags you have.

### Keeping foam3 in step

FOAM lives in the `foam3` folder, a git submodule. Each lesson tag records the
FOAM version it was written with, and later lessons may use a newer one. git
doesn't move `foam3` when you switch tags or branches, so do it yourself:

```bash
git checkout lesson-01
git submodule update
```

- **You forgot** if `git status` shows `modified: foam3 (new commits)`. Run `git submodule update`.
- **Let git do it for you:** `git config submodule.recurse true` makes `checkout`, `switch` and `pull` update `foam3` too, in this repository.
- **After a foam3 update, rebuild with `-c`**, so nothing from the older FOAM is left in the build.

## Reading the docs on GitHub

- **A link lands a little above or below its heading.** GitHub jumps to the heading before the images and math above it have loaded; as they appear, the text moves. Click the link again once the page has loaded and it lands exactly.

## Server

- **Stop the server** with <kbd>Ctrl</kbd>+<kbd>C</kbd>, pressed twice, in the terminal where `./build.sh` runs. This is <kbd>Ctrl</kbd> on a Mac too: <kbd>Cmd</kbd>+<kbd>C</kbd> only copies text.
- **Port 8080 is in use.** Another copy of the app (or something else) is running. Stop it before you build again: press <kbd>Ctrl</kbd>+<kbd>C</kbd> twice in its terminal.
- **The build fails on missing foam3 files.** The submodule isn't checked out: run `git submodule update --init`.
- **`Permission denied (publickey)` when fetching foam3.** The repository uses SSH for `foam3`. Set up SSH keys with GitHub: see the [GitHub SSH guide](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent).
