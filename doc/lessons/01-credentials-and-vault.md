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

## 0. Getting ready

### Your starting point

This lesson starts where lesson 0 ended. Each lesson arrives as a tag in the
original repository, `foam-foundation/FOAM-AILab`, and you'll need the
`lesson-01` tag below. Pick the way you're following the series:

1. **You forked the repository and continue your lesson 0 work in your fork** (the recommended way). A fork doesn't receive new tags by itself, so add the original repository once, under the name `original`, and fetch its tags:

   ```bash
   git remote add original git@github.com:foam-foundation/FOAM-AILab.git
   git fetch original --tags
   ```

2. **You cloned `foam-foundation/FOAM-AILab` directly and continue your lesson 0 work in that clone.** This works, but isn't recommended: you can't push to the original repository, so your work stays local. Still, this series is for learning, so if you stay with this option, fetch the tags from `origin`, which already is the original repository:

   ```bash
   git fetch origin --tags
   ```

3. **You start clean from the finished lesson 0.** Clone your fork (fork the repository on GitHub first if you haven't), fetch the tags from the original repository, and check out the `lesson-00` tag:

   ```bash
   git clone --recurse-submodules git@github.com:<your-account>/FOAM-AILab.git
   cd FOAM-AILab
   git remote add original git@github.com:foam-foundation/FOAM-AILab.git
   git fetch original --tags
   git checkout lesson-00
   git submodule update
   ```

`git tag` now lists `lesson-01`. You'll use it at the end to compare your work,
or to catch up if you get stuck. When a later lesson comes out, only the fetch
is needed again.

### Update FOAM

This lesson uses a newer FOAM than lesson 0. Update the `foam3` folder to the
version in the `lesson-01` tag:

```bash
git checkout lesson-01 -- foam3
git submodule update
```

Only `foam3` changes; your own files stay as they are. `git status` now lists
`foam3` under "Changes to be committed", which is expected.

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
box, such as the ones for the LLM providers it supports:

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

### Registered at startup, created when needed

When the server starts, it reads every CSpec and registers each one by name in
the **context**, `x`, FOAM's registry of services. Registering isn't creating:
what goes into the context under that name is a factory that knows how to
create the service. The service itself is created the first time code asks for
it, for example `x.get("credentialDAO")`, or at startup if the CSpec says
`"lazy": false`.

The CSpec tells the factory how to create the service, in one of three ways:

- **`serviceScript`**: code whose return value is the service, as in `credentialDAO` above. The factory runs it when the service is first needed.
- **`serviceClass`**: the name of a class. The factory creates it with its no-argument constructor. From `foam3/src/services.jrl`:
  ```js
  p({"class":"foam.core.boot.CSpec", "name":"httprouter", "serviceClass":"foam.core.http.NanoRouter"})
  ```
- **`service`**: the object itself, written into the CSpec: its class and the values of its properties. It's created earlier than the other two, when the server reads the CSpec from the journal, the same way a credential is created from a `p({...})` row. The factory only hands it out. The web server is one, from the same file (shortened):
  ```js
  "service": {
    "class": "foam.core.jetty.HttpServer",
    "welcomeFiles": ["welcome"],
    ...
  }
  ```

If a CSpec has more than one of them, `service` wins, then `serviceClass`,
then `serviceScript`.

| | Pros | Cons |
|---|---|---|
| `serviceScript` | Any setup: builders, indexes, other services from `x`, and decorators (below) | The code is a string, checked only when it runs, so a mistake shows up at runtime, not in the build |
| `serviceClass` | The simplest form, and the class is compiled with the app | No properties can be set; any setup has to live in the class itself |
| `service` | Properties are set without code, and a later CSpec can change them, such as the web server's port | Only for objects that properties alone can configure; there's no code to look up other services or add decorators |

### Decorators

A `serviceScript` is also where you'll most often meet one of FOAM's key
patterns, the **decorator**. A decorator implements the same interface as the
service it wraps, adds one job of its own, and passes each call on to its
`delegate`. The `llmService` CSpec in `foam3/src/foam/core/ai/services.jrl`
builds a chain of them:

```js
"serviceScript":"""
  return new foam.core.ai.llm.LoggingLLMService.Builder(x)
    .setDelegate(new foam.core.ai.llm.PMLLMService.Builder(x)
      .setDelegate(new foam.core.ai.llm.provider.ClaudeLLMService.Builder(x).build())
      .build())
    .build();
"""
```

A call to `llmService` is logged by `LoggingLLMService`, timed by
`PMLLMService` (PM for performance measurement), and finally answered by
`ClaudeLLMService`, which talks to the provider. Code that calls
`x.get("llmService")` sees a single `LLMService` and knows nothing of the
layers. Because every layer honors the same interface, one can be added,
removed or replaced, for example `ClaudeLLMService` with `OpenAILLMService`, by
changing the script, not the callers.

`credentialDAO` works the same way, only less visibly. `EasyDAO` is a
convenience class that chains a few common DAO decorators for you, such as the
journal and the authorization check, chosen by the settings you give it.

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

CSpecs were a useful detour: they show how an application is put together
from named services, and how a deployment can choose which vault keeps its
secrets without touching any code. Now back to the credentials.

As we saw, the credentials live in `credentialDAO`. A credential has many
properties, and only a few of them are potentially secrets. Which ones is
decided by the credential's type:

- The base type, `Credential`, is for a service that logs in with a user name and a password. `password` is potentially a secret; `username` and `url` never are, and are always read as they are.
- `APIKeyCredential`, the type we follow in this lesson, adds `apiKey`, which is potentially a secret too.

Potentially, because whether these properties are actually treated as secrets
is decided by the journal record: they are, only if the record names a vault in
its `vault` field.

**The credential names a vault.** In this example, properties that are potential secrets are treated as
such: they hold aliases, the names of the secrets in that vault, and the
vault holds the secrets themselves. All of foam3's LLM credentials work this
way, for example Claude's:

```js
c({"class":"foam.core.auth.APIKeyCredential","id":"foam/llm/claude","serviceName":"ClaudeLLMService","vault":"vaultSecrets","apiKey":"foam/llm/claude/api-key"})
```

`apiKey` is one of `APIKeyCredential`'s potential secrets, and this record
names a vault, `"vault":"vaultSecrets"`. So `apiKey` is treated as a secret:
the value in its pair, `"apiKey":"foam/llm/claude/api-key"`, is not the API
key but an alias, the name to read from `vaultSecrets`. The real API key is the
secret stored under that alias in the vault. If the alias isn't in the vault,
asking for the key fails with an error. Properties that aren't potential
secrets, such as `serviceName`, hold plain values as usual.

**The credential names no vault.** Leave out `vault`, however, and nothing is
treated as a secret: its potential secrets hold the values themselves. For
example, a local model server that accepts any key, as Ollama does, could have:

```js
p({"class":"foam.core.auth.APIKeyCredential","id":"example/local-llm","apiKey":"ollama"})
```

Here `apiKey` is `ollama`, and that is the key the service sends.

That is what a credential holds. Now let's see how a service uses one. Here is
an excerpt, shortened, from the actual implementation of
[`OpenAILLMService`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/ai/llm/provider/OpenAILLMService.js),
foam3's service for OpenAI's models. It uses the `APIKeyCredential`
`foam/llm/openai`, which names `vaultSecrets` like Claude's above. When the
service needs its API key, it finds its credential and asks it for the secret:

```js
{
  // The id of the credential this service uses, a row in credentialDAO
  class: 'String',
  name: 'credentialId',
  value: 'foam/llm/openai'
},
{
  class: 'String',
  name: 'apiKey',
  javaGetter: `
    // Find the credential record by its id, foam/llm/openai
    foam.core.auth.APIKeyCredential cred = (foam.core.auth.APIKeyCredential)((foam.dao.DAO) getX().get("credentialDAO")).find(getCredentialId());
    if ( cred == null ) 
      throw new RuntimeException("LLM credential not found: " + getCredentialId());

    // Ask the credential for its secret: the credential itself resolves its alias in the vault it names, and returns the real API key
    return cred.getApiKeySecret(getX());
  `
}
```

1. The service finds its credential, `foam/llm/openai`.
2. The service asks the credential for its secret, with `getApiKeySecret`.

Notice what the service's code doesn't do: it never checks whether the
credential names a vault. The same two steps work for both kinds of record you
saw above, with a vault or without. The service just asks for the API key, and
the credential decides what that means.

That decision comes from the
[`KeyStoreAware`](https://github.com/foam-foundation/foam3/blob/development/src/foam/core/security/KeyStoreAware.js)
interface. The base `Credential` type implements it, so every credential gets
the `vault` field and a method, `resolveSecret`. A credential type marks a
property as a potential secret by reading it through `resolveSecret`:
`getApiKeySecret` is a single line, `return resolveSecret(x, getApiKey());`.
`resolveSecret` then does what the two cases above describe:

- **The record names a vault:** the value is an alias. `resolveSecret` asks that vault for the secret stored under it, and returns the secret.
- **The record names no vault:** the value is returned as it is.

The vault is found by name, like any other service, so neither the LLM service
nor the credential knows what kind of vault answered. And because the secret is
fetched on every call, a key you replace in the vault is used on the next call,
without a restart.

> 🐒 **Curious?** `KeyStoreAware` isn't tied to credentials. Any class with a
> secret to read can implement it and get the same `vault` field and
> `resolveSecret`. Credentials are simply where secrets are most often kept,
> which is why the base `Credential` type implements it for every credential.
> In foam3, `OAuthProvider` uses it for its client secret, and
> `SslContextFactory` for its keystore passwords. For the full picture, foam3's
> [Credentials & Vaults guide](https://github.com/foam-foundation/foam3/blob/development/doc/guides/CredentialManagement.md)
> is the reference for everything in this lesson. And a secret doesn't have to
> be a short value: `KeyStoreAware` also has `resolveKeyStore`, which reads a
> whole file stored in the vault as base64, such as a PKCS12 certificate
> store, and loads it. Don't let this method's name mislead you: "keystore"
> here means a file of keys and certificates, not the vault, which the next
> section covers.

## 6. The vault

A **vault** is a service that returns a secret when it's given an alias. In
FOAM that contract is the `KeyStoreManager` interface, and a vault is
registered with a CSpec like any other service.

foam3 doesn't register `vaultSecrets` by default, and that is on purpose.
Where secrets should be kept depends on where the application runs and on the
business behind it: a laptop, a shared test server, or a cloud account with
its own security rules. Each deployment makes that choice.

What foam3 does provide are `KeyStoreManager` implementations, to use as they
are or as models for your own:

| Class | What it does |
|---|---|
| `FileKeyStoreManager` | Reads `alias=secret` lines from a plain file |
| `StorageKeyStoreManager` | Manages a Java KeyStore file, for keys and certificates |
| `CachingKeyStoreManager` | A decorator: remembers the secrets another vault returns |
| `EmptyKeyStoreManager` | Returns an empty secret, for tests |

### For development: a file

`FileKeyStoreManager` is the vault for development. foam3 registers it as
`vaultSecrets` in the `vault` deployment, `foam3/deployment/vault/services.jrl`:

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

It suits development and sandbox environments well. It needs nothing but a
file, and a team can share development keys by exchanging that one file over a
safe channel.

> [!IMPORTANT]
> It isn't suitable for production. The secrets sit in plain text on the
> server, readable by anyone with access to the machine or its backups.
> Encrypting the file doesn't solve that: the key that decrypts it is a secret
> too, and it has to be kept somewhere. You're back where you started, a
> chicken and egg problem.

### For production: a secrets manager

A cloud secrets manager, such as AWS Secrets Manager, breaks that circle. The
server doesn't hold any key to the vault. Instead, the environment it runs in
has an identity: on AWS, the instance or container is assigned an IAM **role**,
and a policy allows that role to read specific secrets, and nothing else. The
server picks up short-lived credentials for its role from the environment, so
there is no secret on disk to steal. Access is tied to where the code runs,
every read is logged, and a secret can be rotated in one place.

foam3 doesn't currently include a default AWS vault implementation, but an
application that runs on AWS can provide its own: a class that implements
`KeyStoreManager` and reads secrets through the AWS SDK, registered under the
same name in the application's production deployment.
For example, with a hypothetical `com.example.security.AWSSecretsManager`
wrapped in the caching decorator, the CSpec would look something like this:

```js
p({
  "class": "foam.core.boot.CSpec",
  "name": "vaultSecrets",
  "lazy": false,
  "serviceScript": """
    return new foam.core.security.CachingKeyStoreManager(
      new com.example.security.AWSSecretsManager.Builder(x)
        .setRegionId("us-east-1")
        .build());
  """
})
```

Nothing else changes: the credentials still say `"vault":"vaultSecrets"`, and
the code that reads them is the same. That is the CSpec and interface pattern
from section 4, doing its job.

> 🐒 **Curious?** AWS's own documentation:
> [What is AWS Secrets Manager?](https://docs.aws.amazon.com/secretsmanager/latest/userguide/intro.html)
> and, for the roles and policies that decide who may read a secret,
> [Authentication and access control for AWS Secrets Manager](https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access.html).

### Set up the development vault

Back to what this series needs. FOAM-AILab runs on your own machine, so the
file-based vault from foam3's `vault` deployment is the right choice: no cloud
account, no extra service, just one file that you control. Let's set it up.

Here is its CSpec again for the FileKeyStoreManager, from `foam3/deployment/vault/services.jrl`:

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

`setSecretsPath` is relative to where the running app lives, not to your
repository. The build installs the app in `/opt/aILab`, next to its `bin`,
`journals` and `logs` folders, so the good place for our secrets file is
`/opt/aILab/var/dev-secrets.env`.

That choice is deliberate:

- **It's outside the repository.** Anything in your working copy is one `git add .` away from being committed and pushed. A file that isn't there can't be committed by accident.
- **It's where the app runs, not where its code is.** A secret belongs to a running app, not to its source. A shared sandbox server, for example, runs a build and has no checkout of the repository, so a path into the repository wouldn't exist there, while `/opt/aILab/var` does.
- **It survives rebuilds.** `-j` clears the runtime journals, but leaves `var` alone, so your keys stay put. Every clone or branch you build uses the same file.

Since we're building this app from scratch, the file doesn't exist in that
location yet. foam3 provides a template to get us started, with a placeholder
line for each of its aliases. Copy it into place, and make it readable only by
you:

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

The vault comes in its own deployment, `vault`, which the default build doesn't
include. Add it with `-J`, next to `demo`:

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

The vault is ready; now it needs your secrets. As section 1 showed, this
project needs two: a Hugging Face access token, which everyone needs, and an
OpenAI API key, only if you choose OpenAI to generate samples. Neither is used
until a later lesson, but creating them now means the vault is complete
before any code depends on it.

### The Hugging Face token

You'll use this token in lesson 10 to publish the dataset and the model. On
Hugging Face, open **Settings → Access Tokens**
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

Your vault now holds the Hugging Face token, but nothing in the app points to
it yet. The app already has three credentials, the ones foam3 ships for its
built-in LLM providers. Hugging Face isn't one of them: foam3 doesn't know
this app will publish models, so it doesn't provide a credential for it. We'll
add it ourselves, at the app level, and that makes it a good example of how to
add a credential for any service your app needs.

Remember the split from section 2, because this is where it's easiest to mix
up:

- The **secret** is the token itself. You already put it in the vault, in the previous section, and that is the only place it lives.
- The **credential** is a record that describes how to reach the secret: its type, the vault to ask, and the alias to ask for. It holds no secret, so it goes in a journal file in the repository, like any other configuration.

The alias ties the two together, so it needs a name that is clear and won't
clash with anyone else's. Aliases follow a pattern, `namespace/service/field`.
foam3's start with `foam/`, so the app's start with `ailab/`: this one is
`ailab/huggingface/token`, the same name you used in the vault file.

The app's own journals live in the `journals` folder of your clone, next to
the `menus.jrl` you edited in lesson 0. Add the credential there:

1. In your clone of FOAM-AILab, open the `journals` folder, for example `~/github/FOAM-AILab/journals`.
2. Create a new file named `credentials.jrl`. The name matters: it must match foam3's `credentials.jrl`, so the build merges the two into one `credentials` journal.
3. Copy the lines below into it, and save the file.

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


## 9. Check the token

Nothing in the app calls Hugging Face yet, so check the token from the command
line. The check reads the token from the vault file, the same file and the
same `ailab/huggingface/token` line the app will read. So if it works here, the
app will find the right token too.

Ask Hugging Face who the token belongs to:

```bash
curl -s https://huggingface.co/api/whoami-v2 \
  -H "Authorization: Bearer $(grep '^ailab/huggingface/token=' /opt/aILab/var/dev-secrets.env | cut -d= -f2-)"
```

The answer includes your Hugging Face user name. That one call checks two
things at once:

- **The token works.** Hugging Face accepts it and tells you whose it is.
- **The vault line is right.** `grep` looks for the alias exactly as the credential names it. A typo in the alias makes `grep` find nothing, and the call fails, just as the app would.

And because the token is read from the file, you never type it, so it doesn't
end up in your shell history.

With an OpenAI key, the same check lists the models your key can use, at no
cost:

```bash
curl -s https://api.openai.com/v1/models \
  -H "Authorization: Bearer $(grep '^foam/llm/openai/api-key=' /opt/aILab/var/dev-secrets.env | cut -d= -f2-)"
```

> [!WARNING]
> Hugging Face's own guides suggest `hf auth login`. It saves another copy of
> the token in your home folder. Keep the vault file as the only copy.


## 10. Checkpoint

- [ ] `/opt/aILab/var/dev-secrets.env` exists, readable only by you, with your Hugging Face token.
- [ ] The server log shows `Secrets loaded` after a build with `-Jdemo,vault`.
- [ ] Admin sees four rows on **Admin → Credentials**; opening `ailab/huggingface` shows only its alias in **API Key**.
- [ ] Demo has no Credentials menu.
- [ ] The `curl` check answers with your Hugging Face user name.
- [ ] `git status` shows `journals/credentials.jrl`, and no secret anywhere in the repository.

Compare with the `lesson-01` tag: `git diff lesson-00 lesson-01`.

## 11. Troubleshooting

See also the [Tips](tips.md) page.

- **The log says `Secrets file not found`.** The file isn't at `/opt/aILab/var/dev-secrets.env`. Check the name with `ls /opt/aILab/var`; a Finder copy may still end in `.template`.
- **No `Secrets loaded` line at all.** The build didn't include the vault: build with `-Jdemo,vault`.
- **A provider says your key is invalid.** Check the log for `Vault not found`. If the build left out the `vault` deployment, the credential can't find its vault and sends its alias, such as `foam/llm/openai/api-key`, as the key. Build with `-Jdemo,vault`.
- **`curl` answers with an error about the token.** The line may have spaces around `=`, the token may be cut short, or it was refreshed on Hugging Face. Copy it again.
- **`curl` sends no token.** `grep` found no line: the alias in the file is spelled differently from `ailab/huggingface/token`.
- **The Hugging Face row is missing.** Check the file is `journals/credentials.jrl`, then build again.

## Next

[Lesson 2: Crawl the sources](02-crawl-the-sources.md): find the files the dataset
will be built from, starting with foam3.
