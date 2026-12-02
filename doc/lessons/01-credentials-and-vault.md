# Lesson 1: Credentials and the vault

The pipeline will talk to outside services: an LLM writes training samples,
and Hugging Face hosts the finished model. Each service wants proof of who is
calling, a key or a token. In this lesson you give those keys one safe place,
and see how FOAM uses them without ever writing them into the app.

**What you'll learn:**

- The difference between authentication and authorization, and which part of a credential does which
- How FOAM keeps a credential, which is safe to share, apart from its secret, which only the vault holds, and how an app adds credentials of its own
- What a CSpec is, using the vault as the example: how the server builds a service from its CSpec, finds it by name, and lets each deployment choose which vault answers to that name

**Before you start:**

- Finish [lesson 0](00-setup.md).
- Create a free [Hugging Face account](https://huggingface.co/join) if you don't have one yet.
- Optional: if you plan to generate samples with OpenAI instead of Ollama, create an [OpenAI platform account](https://platform.openai.com/signup).

**Starting point:** the `lesson-00` tag. **End state:** the `lesson-01` tag.

## 0. Housekeeping: update your fork


In lesson 0 you forked the repository and cloned your fork. From now on you
keep working in that clone, and each new lesson arrives as a tag in the
original repository, `foam-foundation/FOAM-AILab`. Your fork doesn't receive
new tags by itself.

To follow along, add the original repository once, under the name `upstream`:

```bash
git remote add upstream git@github.com:foam-foundation/FOAM-AILab.git
```

Then fetch its tags:

```bash
git fetch upstream --tags
git tag
```

The list now includes `lesson-01`. You'll use it at the end to compare your
work, or to catch up if you get stuck. When a later lesson comes out, only
`git fetch upstream --tags` is needed again.

Continue from your own lesson 0 work. If you'd rather start clean, check out
the tag instead:

```bash
git checkout lesson-00
git submodule update
```

> [!IMPORTANT]
> The `lesson-01` tag uses a newer version of FOAM than `lesson-00`. Every time
> you check out a lesson tag, run `git submodule update` as well, so the `foam3`
> folder matches the tag. If `git status` shows `modified: foam3 (new commits)`,
> you forgot. 

## 1. Third-party services: authentication and authorization

Like most applications of this kind, FOAM-AILab relies on third-party
services. This series uses two:

| Service | Used for | Who needs it | First used |
|---|---|---|---|
| Hugging Face | Publishing the dataset and the model | Everyone | Lesson 10 |
| OpenAI | Generating samples with a paid API instead of Ollama | Optional | Lesson 4 |

Before a service does anything for you, it answers two questions:

- **Authentication: who is calling?** OpenAI and Hugging Face don't know you, so every call carries proof: an API key for OpenAI, an access token for Hugging Face. Whoever holds it *is* you, as far as the service can tell. That is what makes it a **secret**.
- **Authorization: what may the caller do?** This is decided where the key is made: a Hugging Face token can be read-only or allowed to write, and an OpenAI key can be limited to one project. Give each key only the rights it needs.

Another example of authentication and authorization is our app itself. When
you log in as admin or demo, the app checks your password: that is
authentication. What you can see and do once you're in is authorization: admin
sees every menu, while demo sees only the **About** page from lesson 0.

## 2. The problem: where secrets end up

Secrets tend to end up wherever they were first needed: a config file, a
script, a notebook cell, the code itself. From there they spread into git
history, screenshots and chat messages, and onto every machine the project is
copied to. When a key leaks, nobody can say where all its copies are.

FOAM avoids this by splitting what it knows about a service into two parts:

- The **credential** describes how the app authenticates with one service. Its type says what the service expects: an `APIKeyCredential` holds an API key, and a Hugging Face token fits it too. Its `apiKey` field could hold the API key itself, but then the key would travel with the credential. Instead it holds an **alias**, a name for the secret, and the credential names a vault, such as `vaultSecrets`, in which to look that alias up. Which vault answers to that name, a local file in development or a secrets manager in production, is decided by the deployment. The credential proves nothing on its own, so it can be committed to git and shown on screen.
- The **secret** is the actual API key, or for Hugging Face, the access token. It lives only in the vault, and only the server reads it, at the moment it calls the service.

Neither secret is needed yet, and that is the point: each gets one home before
any code depends on it.

## 3. Credentials in FOAM

Build with the usual command and log in as admin:

```bash
./build.sh -Jdemo -jc
```

Open **Admin → Credentials**. FOAM comes with a few credentials out of the
box, such as the ones for the LLM providers it supports out of the box:

![The Credentials screen with foam3's three LLM credentials](images/01-credentials-foam.png)

Nobody typed these rows in. They come from a journal file in foam3,
`foam3/src/foam/core/ai/credentials.jrl`:

```js
c({"class":"foam.core.auth.APIKeyCredential","id":"foam/llm/claude","serviceName":"ClaudeLLMService","vault":"vaultSecrets","apiKey":"foam/llm/claude/api-key"})
c({"class":"foam.core.auth.APIKeyCredential","id":"foam/llm/openai","serviceName":"OpenAILLMService","vault":"vaultSecrets","apiKey":"foam/llm/openai/api-key"})
c({"class":"foam.core.auth.APIKeyCredential","id":"foam/llm/deepseek","serviceName":"DeepSeekLLMService","vault":"vaultSecrets","apiKey":"foam/llm/deepseek/api-key"})
```

> [!NOTE]
> `c` marks a create and `p` a put. When journals are loaded, both add the
> row, or merge it into an earlier one with the same id.

Each row is a credential as described in section 2:

- `class` is the type of credential. `APIKeyCredential` fits any service that takes a single API key or token.
- `id` is the name code uses to find the credential.
- `serviceName` is the FOAM service that uses it.
- `vault` is the name of the vault to ask for the secret.
- `apiKey` is the alias, the secret's name in that vault. It is not the API key itself.

Log in as demo: there is no Credentials menu. Only admin may see credentials;
that is FOAM's own authorization at work.

Look at the names in these rows: `vaultSecrets` and `OpenAILLMService` are
services, and the rows themselves are kept by a service too, `credentialDAO`.
Before following a credential to its secret, it's worth seeing what a service
is in FOAM and how one gets its name.

## 4. Services and CSpecs

FOAM's server is called **CORE** (Context-Oriented Runtime Environment). It
has a single service built in: the list of all the others. Everything else,
the web server, logging, authentication, every DAO, and soon the vault, is
described by a **CSpec** (CORE Service Specification): a record that says how
to build one service and the name to register it under.

### A first CSpec

Here is the CSpec for the DAO behind the Credentials screen, shortened, from
`foam3/src/foam/core/auth/services.jrl`:

```js
p({
  "class":"foam.core.boot.CSpec",
  "name":"credentialDAO",
  "serve":true,
  "serviceScript":`
    return new foam.dao.EasyDAO.Builder(x)
      .setOf(foam.core.auth.Credential.getOwnClassInfo())
      .setJournalType(foam.dao.JournalType.SINGLE_JOURNAL)
      .setJournalName("credentials")
      .build();
  `
})
```

- `name` is the name the service is registered under.
- `serviceScript` is the code that builds the service (more on this below).
- `serve` makes the service reachable from the browser. The Credentials screen reads `credentialDAO` this way.
- `lazy` isn't set, so it has its default, `true`: the service is built the first time something asks for it. `"lazy": false` builds it at startup.

`setJournalName("credentials")` is also where the rows above come from. The
build merges every `credentials.jrl` into one `credentials.0` journal, the same
way it merges menus and flows (see lesson 0's
[refresher on journals](00-setup.md#6-refresher-flags-and-journals)), and this
DAO loads it at startup.

### Three ways to build a service

A CSpec says how to build its service in one of three ways:

- **`serviceScript`**: code whose return value is the service, as in `credentialDAO` above. Use it when the service needs setup, such as a DAO with its journal and indexes.
- **`serviceClass`**: the name of a class, created with its no-argument constructor. The simplest form, from `foam3/src/services.jrl`:
  ```js
  p({"class":"foam.core.boot.CSpec", "name":"httprouter", "serviceClass":"foam.core.http.NanoRouter"})
  ```
- **`service`**: a ready-made object written as JSON, with its properties set. The web server is one, from the same file (shortened):
  ```js
  "service": {
    "class": "foam.core.jetty.HttpServer",
    "welcomeFiles": ["welcome"],
    ...
  }
  ```

If a CSpec has more than one of them, `service` wins, then `serviceClass`,
then `serviceScript`.

### Boot and the context

When the server starts, it reads every CSpec and registers each one by name in
the **context**, `x`, FOAM's registry of services. Nothing is built yet,
except the services marked `"lazy": false`. Code that needs a service asks the
context for it by name, for example `x.get("credentialDAO")`, and the service
is built on that first request.

### Where CSpecs come from

CSpecs come from `services.jrl` files, the same way credentials come from
`credentials.jrl`. A package that adds services has its own, so there are many
of them, and the build merges them all into one `services.0`: foam3's first,
then the app's, then those of each deployment you name with `-J`.

When two records have the same name, the later one is merged into the earlier
one, and only the fields it sets change. That is how an app or a deployment
changes a framework service without copying it. Watch the order from the
previous section, though: if foam3's record has a `serviceClass` and your
record gives a `serviceScript`, foam3's class still wins. Clear it in your
record with `"serviceClass":""`.

> [!NOTE]
> Notice the pattern: the same journal format holds very different things. In
> lesson 0 it was menus, themes, flows and permissions; here it is credentials,
> and the CSpecs that define the services themselves. From lesson 4 on, it will
> be plain data, such as your dataset's samples. In FOAM, almost everything an
> app is made of is data in a DAO, and a journal is how that data is written
> down. When you wonder where something in the app comes from, look for a
> `.jrl` file first.

### A name and an interface

Code asks for a service by name, and then uses it through an interface:
`credentialDAO` is used as a `DAO`, and a vault as a `KeyStoreManager`, which
returns a secret for an alias. Any service that implements the same interface
can stand behind that name. Change the CSpec to instantiate a different class
that honors the same interface contract, and the calling code doesn't change.
That is polymorphism, chosen by configuration rather than by code, and the
vault is built on exactly that.

> 🐒 **Curious?** **Admin → Services** lists every CSpec in the running app,
> with its status. foam3's [CORE and CSpecs guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/CORE.md)
> explains how the server boots from them, every CSpec field, and how one
> CSpec [overrides another](https://github.com/foam-foundation/foam3/blob/development/doc/guides/CORE.md#23-generations-and-overrides).

## 5. From credential to secret

Now the names in a credential can be followed. A shortened version of the
code in [`OpenAILLMService`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/llm/provider/OpenAILLMService.js)
that gets its API key:

```js
{
  class: 'String',
  name: 'apiKey',
  javaGetter: `
    foam.core.auth.APIKeyCredential cred = (foam.core.auth.APIKeyCredential)
      ((foam.dao.DAO) getX().get("credentialDAO")).find(getCredentialId());
    if ( cred == null ) throw new RuntimeException("LLM credential not found: " + getCredentialId());
    return cred.getApiKeySecret(getX());
  `
}
```

1. `getX().get("credentialDAO")` asks the context for the service registered by the CSpec above, and `find` gets the credential by its id, `foam/llm/openai`.
2. `getApiKeySecret` reads the credential's `vault` field and asks the context for that service the same way: `x.get("vaultSecrets")`.
3. The vault looks up the alias, `foam/llm/openai/api-key`, and returns the real API key.

Neither the LLM service nor the credential knows what kind of vault answered.
And because the key is fetched on every call, a key you replace in the vault is
used on the next call, without a restart.

If the **Vault** field is empty, `getApiKeySecret` returns the API key field
as it is, so a real key typed there would work too. That shortcut exists for
quick tests. Don't use it for a real key: the key would sit in the journal, on
the Credentials screen, and in git if the row is committed.

> 🐒 **Curious?** foam3's [Credentials & Vaults guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/CredentialManagement.md)
> is the reference for everything in this lesson, including how a new LLM
> provider is wired to its credential.

## 6. The vault

A **vault** is a service that returns a secret when it's given an alias, so it
is registered with a CSpec like any other service. foam3 doesn't register
`vaultSecrets` by default. It comes with the `vault` deployment,
`foam3/deployment/vault/services.jrl`:

```js
p({
  "class": "foam.core.boot.CSpec",
  "name": "vaultSecrets",
  "lazy": false,
  "serviceScript": """
    return new foam.core.security.FileKeyStoreManager.Builder(x)
      .setSecretsPath("../var/dev-secrets.env")
      .build();
  """
})
```

This is the development vault. A production deployment registers a different
vault, such as a cloud secrets manager, under the same name, `vaultSecrets`.
The credentials and the code that reads them stay the same.

`FileKeyStoreManager` is the vault for development: it reads the secrets from
a plain file. The path is relative to the app's folder, so the file is
`/opt/aILab/var/dev-secrets.env`, outside the repository. It can't be
committed by accident.

Create the file from foam3's template, readable only by you:

```bash
mkdir -p /opt/aILab/var
cp foam3/deployment/vault/dev-secrets.env.template /opt/aILab/var/dev-secrets.env
chmod 600 /opt/aILab/var/dev-secrets.env
```

> [!IMPORTANT]
> Use the terminal for the copy, not Finder. Finder hides the `.template`
> ending, so a copy made there may still be called
> `dev-secrets.env.template`, and the vault won't find it.

The file has one secret per line, `alias=secret`. Lines starting with `#` are
comments. The template comes with placeholders for foam3's aliases:

```sh
foam/llm/claude/api-key=sk-ant-api03-REPLACE_ME
foam/llm/openai/api-key=sk-REPLACE_ME
foam/llm/deepseek/api-key=sk-REPLACE_ME
```

The vault is a deployment, so add it to the build with `-J`, next to `demo`:

```bash
./build.sh -Jdemo,vault -jc
```

The server log confirms the vault read the file:

```bash
grep "Secrets loaded" /opt/aILab/logs/logs
```

```
FileKeyStoreManager,Secrets loaded,3
```

From now on, build with `-Jdemo,vault`.

## 7. Your keys

### The Hugging Face token

On Hugging Face, open **Settings → Access Tokens**
([huggingface.co/settings/tokens](https://huggingface.co/settings/tokens)) and
click **Create new token**:

- **Token type:** Fine-grained. It can't be changed later.
- **Token name:** anything that tells you later what it's for, such as `aiLab`.
- **Presets:** Write ("Push models and datasets to the Hub"). Lesson 10 publishes to repositories under your account, and this is all it needs.
- **Applies to:** your account only. Leave organizations empty.

Click **Create token**. Hugging Face shows the token once. Paste it straight
into the vault file, as a new line at the end, with no spaces around `=`:

```sh
ailab/huggingface/token=hf_your_token
```

If you lose it, open the token on the same page and choose **Invalidate and
refresh** to get a new one. Hugging Face's
[User access tokens](https://huggingface.co/docs/hub/security-tokens) page
explains the token types.

### The OpenAI key (optional)

Only if you'll generate samples with OpenAI: create a key on the
[API keys](https://platform.openai.com/api-keys) page of your OpenAI platform
account. API use is billed
separately from a ChatGPT subscription. Replace the placeholder on the
`foam/llm/openai/api-key` line with your key.

Leave the other placeholder lines as they are. Ollama runs on your own machine
and needs no key.

## 8. Add the app's own credential

foam3's credentials cover its LLM providers. Hugging Face is a service this
app needs, so the app adds the credential itself. Aliases follow a naming
pattern, `namespace/service/field`: foam3's start with `foam/`, so the app's
start with `ailab/`.

Create `journals/credentials.jrl`:

```js
// Credentials the app adds next to foam3's (foam3/src/foam/core/ai/credentials.jrl).
// apiKey holds a vault alias, not the token: the token is the
// ailab/huggingface/token line in /opt/aILab/var/dev-secrets.env.
p({"class":"foam.core.auth.APIKeyCredential","id":"ailab/huggingface","spid":"aILab","serviceName":"Hugging Face","vault":"vaultSecrets","apiKey":"ailab/huggingface/token"})
```

- `id`: the name code uses to find the credential.
- `spid`: the app's service provider, as on the About page in lesson 0.
- `vault` and `apiKey`: which vault to ask, and for which alias.

Rebuild:

```bash
./build.sh -Jdemo,vault -jc
```

The build merges your file into the `credentials` journal after foam3's, the
same way your `menus.jrl` was merged in lesson 0. **Admin → Credentials** now
shows four rows:

![The Credentials screen with the app's Hugging Face credential](images/01-credentials-with-hf.png)

Run `git status`: the only new file is `journals/credentials.jrl`, and it holds
no secret. The token stays in `/opt/aILab/var`.

> 🐒 **Curious?** You can also create a credential on the Credentials screen.
> It is then stored in the runtime journal, `/opt/aILab/journals/credentials`,
> which `-j` deletes on the next build. A credential the app always needs
> belongs in `journals/credentials.jrl`.

## 9. Check the token

Nothing in the app calls Hugging Face yet, so check the token from the command
line. Ask Hugging Face who it belongs to, reading the token from the vault
file:

```bash
curl -s https://huggingface.co/api/whoami-v2 \
  -H "Authorization: Bearer $(grep '^ailab/huggingface/token=' /opt/aILab/var/dev-secrets.env | cut -d= -f2-)"
```

The answer includes your Hugging Face user name. Reading the token from the
file means you never type it, so it doesn't end up in your shell history. It
also checks the exact line the vault reads: a typo in the alias makes `grep`
find nothing, and the call fails.

With an OpenAI key, the same check lists the models your key can use, at no
cost:

```bash
curl -s https://api.openai.com/v1/models \
  -H "Authorization: Bearer $(grep '^foam/llm/openai/api-key=' /opt/aILab/var/dev-secrets.env | cut -d= -f2-)"
```

> [!WARNING]
> Hugging Face's own guides suggest `hf auth login`. It saves another copy of
> the token in your home folder. Keep the vault file as the only copy.

> 🐒 **Curious?** In production, only the `vaultSecrets` service changes: it
> reads from a secrets manager in the cloud instead of a file, such as AWS
> Secrets Manager. The credential rows stay exactly as they are. See
> [Wiring vaultSecrets](https://github.com/foam-foundation/foam3/blob/development/doc/guides/CredentialManagement.md#wiring-vaultsecrets)
> in the guide.

## 10. Checkpoint

- [ ] `/opt/aILab/var/dev-secrets.env` exists, readable only by you, with your Hugging Face token.
- [ ] The server log shows `Secrets loaded` after a build with `-Jdemo,vault`.
- [ ] Admin sees four rows on **Admin → Credentials**; `ailab/huggingface` shows only its alias.
- [ ] Demo has no Credentials menu.
- [ ] The `curl` check answers with your Hugging Face user name.
- [ ] `git status` shows `journals/credentials.jrl`, and no secret anywhere in the repository.

Compare with the `lesson-01` tag: `git diff lesson-00 lesson-01`.

## 11. Troubleshooting

See also the [Tips](tips.md) page.

- **The log says `Secrets file not found`.** The file isn't at `/opt/aILab/var/dev-secrets.env`. Check the name with `ls /opt/aILab/var`; a Finder copy may still end in `.template`.
- **No `Secrets loaded` line at all.** The build didn't include the vault: build with `-Jdemo,vault`.
- **`curl` answers with an error about the token.** The line may have spaces around `=`, the token may be cut short, or it was refreshed on Hugging Face. Copy it again.
- **`curl` sends no token.** `grep` found no line: the alias in the file is spelled differently from `ailab/huggingface/token`.
- **The Hugging Face row is missing.** Check the file is `journals/credentials.jrl`, then build again.

## Next

[Lesson 2: Crawl the sources](README.md#roadmap): find every file the dataset
will be built from.
