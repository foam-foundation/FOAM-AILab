# BM25 Demystified

*By Vesna Urosev* · [![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC_BY--NC--SA_4.0-lightgrey.svg)](../../LICENSE-CONTENT)

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->
**Table of Contents**  *generated with [DocToc](https://github.com/thlorenz/doctoc)*

- [1. Introduction](#1-introduction)
- [2. Notation](#2-notation)
- [3. Ranking by probability of relevance](#3-ranking-by-probability-of-relevance)
- [4. The rarity weight (IDF)](#4-the-rarity-weight-idf)
- [5. The saturation weight (the 2-Poisson model)](#5-the-saturation-weight-the-2-poisson-model)
- [6. Length normalization](#6-length-normalization)
- [7. The full formula](#7-the-full-formula)
- [8. Worked example](#8-worked-example)
- [9. Variants worth knowing](#9-variants-worth-knowing)
- [Appendix A. Logarithms and multiplying probabilities](#appendix-a-logarithms-and-multiplying-probabilities)
  - [A.1 What a logarithm is](#a1-what-a-logarithm-is)
  - [A.2 The graph of the logarithm](#a2-the-graph-of-the-logarithm)
  - [A.3 Laws of logarithms](#a3-laws-of-logarithms)
  - [A.4 The natural logarithm and changing the base](#a4-the-natural-logarithm-and-changing-the-base)
  - [A.5 Multiplying probabilities](#a5-multiplying-probabilities)
  - [A.6 A simple example](#a6-a-simple-example)
- [Appendix B. Zero-shot evaluation](#appendix-b-zero-shot-evaluation)
- [References](#references)

<!-- END doctoc generated TOC please keep comment here to allow auto update -->

**Before you start.** This guide builds BM25 up one piece at a time, with a worked example for the key ideas.

- **What you need coming in:** comfort with basic algebra (plugging numbers into a formula, simplifying a fraction), the idea of a function (an input goes in, an output comes out), and simple notation such as subscripts (t₁, t₂).
- **Explained along the way:** search vocabulary such as collection, term, stopwords and stemming, plus the Σ sum notation (section 2); averages, standard deviation and the Poisson distribution (section 5); logarithms, ln and changing the base, and multiplying probabilities (Appendix A); zero-shot evaluation (Appendix B).
- **Helpful, but not required:** high-school logarithms and some basic probability or statistics will make sections 4 and 5 and Appendix A feel familiar. If you don't have them, everything is explained when it first appears. No programming is needed.

## 1. Introduction

BM25 ("Best Matching 25") is a ranking function: given a query and a collection of documents, it gives each document a relevance score, and results are sorted by that score.

"BM" stands for "best matching" \[1\]. The full name, Okapi BM25, comes from the search engine where it was born. Okapi started in the early 1980s as an online library catalogue in London, then became a research system at City University London, where the team ran it on real databases to study how people actually search \[8\]. Year after year they entered it in the TREC search evaluations, trying one weighting formula after another. BM25 is the one that stuck, introduced at TREC-3 in 1994 \[11\]. It rests on the probabilistic relevance framework that Stephen Robertson, Karen Spärck Jones and colleagues developed from the 1970s onward \[12\].

BM25 builds on an older and simpler scoring idea, **TF-IDF** (term frequency × inverse document frequency). TF-IDF scores a document for a query term by multiplying two things: how often the term appears in the document (its term frequency), and how rare the term is across the whole collection (its inverse document frequency). A word like "the" appears almost everywhere and gets almost no weight; a word like "photosynthesis" is rare and gets a lot. Both treat text as a bag of words: word order doesn't matter, only which terms appear and how often. BM25 keeps the same two ingredients, which become its *rarity weight* and *saturation weight*, and improves on plain TF-IDF in two ways:

- **Term frequency saturates.** In plain TF-IDF every occurrence counts the same. In BM25 the 10th occurrence of a word adds much less than the 1st.
- **Document length is normalized in a tunable way.** A long document doesn't win just because it has more words.

BM25 is the default similarity in Lucene \[2\]. Elasticsearch made it the default in version 5.0 \[3\], and Solr and OpenSearch inherit it from Lucene. It is still the standard baseline that neural retrievers are measured against: in the BEIR benchmark it held up as a robust zero-shot baseline \[14\]. Appendix B explains what zero-shot means and why BM25 does well there.

## 2. Notation

First, a few everyday search words that the rest of the doc uses:

- **Collection:** the full set of documents being searched. Many texts call it the **corpus**; this doc says collection.
- **Document:** one item in the collection that can be returned as a result, such as a web page, an article or a product description.
- **Query:** the text the user searches with.
- **Text analysis:** the steps that turn raw text into a list of terms. The same steps are applied to documents and to queries.
- **Token:** one piece of text after splitting, usually a word. "The cats sat" gives three tokens: the, cats, sat.
- **Stopwords:** very common words such as "the", "a" and "of", which carry little meaning on their own. Some systems remove them during text analysis.
- **Stemming:** cutting words down to a shared root, so that "cats" becomes "cat" and "running" becomes "run". **Lemmatization** does the same job with a dictionary, so it can also turn "mice" into "mouse".
- **Term:** a token after text analysis. Terms are the units BM25 counts and scores.

Every symbol used later in the doc is defined in the table below, so you can come back to it whenever a formula is unclear.

| Symbol | Meaning | Example |
| --- | --- | --- |
| Q | The query, treated as a list of terms after text analysis | "cat mat" → \[cat, mat\] |
| D | One document being scored | "cat sat mat" |
| t | One term (a word after analysis) | cat |
| t ∈ Q | "t is a term of the query"; the ∈ sign means "is an element of" | cat ∈ Q |
| Σ | Sum: a short way of writing x₁ + x₂ + … + xₙ | Σ over t ∈ Q of w(t, D) = w(cat, D) + w(mat, D) |
| w(t, D) | The weight, or contribution, of term t to document D's score: how much evidence of relevance that one term gives for that one document | w(cat, D1) = 0.508 |
| score(D, Q) | The final relevance score of document D for query Q | score(D1, Q) = 1.567 |
| N | Total number of documents in the collection | 3 |
| n\_t | Document frequency: how many documents contain t at least once | n\_cat = 2 |
| tf(t, D) | Term frequency: how many times t occurs in D (just tf when t and D are clear) | tf(cat, D3) = 2 |
| \|D\| | Length of D in tokens, after text analysis | 5 |
| avgdl | Average document length across the collection | 3.667 |
| k₁ | Tuning parameter for how fast term frequency saturates, typically 1.2 to 2.0 | 1.2 |
| b | Tuning parameter for how strongly length is normalized, from 0 to 1 | 0.75 |
| IDF(t) | Inverse document frequency, also called the *rarity weight*: how rare, and therefore informative, term t is | IDF(mat) = 0.981 |

Section 3 writes the score of document D for query Q as a sum of w(t, D) over the query terms. It reads: *to score document D, go through each term t of the query, work out how much that term contributes to D, and add those contributions up.* A query term that does not appear in D contributes 0.

The sum itself is simple. **What BM25 really defines is w(t, D):** how much one term contributes to one document. The rest of this doc is about calculating it. w(t, D) consists of three parts:

- **Rarity weight:** how rare term t is across the collection (covered in section 4).
- **Saturation weight:** how much the count of term t in D is worth, growing less with each extra occurrence (covered in section 5).
- **Length normalization:** adjusts the *saturation weight* for the length of D, which gives the *normalized saturation weight* (covered in section 6).

Section 7 puts them together:

$$
w(t, D) = \text{rarity weight} \times \text{normalized saturation weight}
$$

where:

- **w(t, D)** is the contribution of term t to document D's score.

## 3. Ranking by probability of relevance

The idea behind BM25 is simple: rank documents by how likely they are to be relevant to the query. This is called the Probability Ranking Principle \[7\].

To make that computable, BM25 assumes each query term is separate evidence of relevance. The score then breaks down into one contribution per query term, added up:

$$
\mathrm{score}(D, Q) = w(t_1, D) + w(t_2, D) + \cdots + w(t_n, D) = \sum_{t \in Q} w(t, D)
$$

where:

- **score(D, Q)** is the relevance score of document D for query Q.
- **Q** is the query, as a list of terms t₁, t₂, …, tₙ.
- **n** is the number of terms in the query.
- **t ∈ Q** means "each term t in the query", so the sum on the right is a short way of writing the sum in the middle.
- **w(t, D)** is the contribution of term t to document D's score.

In words: for each term t in the query Q, compute w(t, D), the contribution of that term to document D, and add them up (see section 2). The rest of the theory is about choosing a good w(t, D).

## 4. The rarity weight (IDF)

If you only record whether a term is present or absent, and assume terms are independent given relevance, you get the Robertson–Spärck Jones (RSJ) weight \[9\]:

$$
w_{RSJ}(t) = \ln \frac{N - n_t + 0.5}{n_t + 0.5}
$$

where:

- **w\_RSJ(t)** is the Robertson–Spärck Jones weight of term t.
- **N** is the total number of documents in the collection.
- **n\_t** is the number of documents that contain t (its document frequency).
- **0.5** is a smoothing constant added to the top and bottom.

**What the fraction compares.** Leave out the 0.5 for a moment. N − n\_t is the number of documents that do *not* contain t, and n\_t is the number that do. So the fraction says how many documents lack the term for every one document that has it. A rare term gives a big number, and a common term gives a small one.

![Bar chart: documents without t per document with t, for terms found in 1, 10, 25, 50, 75 and 90 of 100 documents](images/bm25-01-ratio-by-rarity.png)

When exactly half the documents contain the term, the two groups are the same size and the ratio is 1.

**Why take the logarithm.** The raw ratio is not used directly, for three reasons:

1. **It compresses the range.** The raw ratio grows with the size of the collection, so in a large collection a single rare term would get a huge weight. Taking the log normalizes the weights, reducing the impact of collection size: rare terms still score higher than common ones, but no single term dominates the query.
2. **It puts "no evidence" at 0.** A ratio of 1, where half the documents contain the term, becomes log 1 = 0. Rarer terms get a positive weight. Terms in more than half the documents get a negative one.
3. **It turns multiplying into adding.** The theory combines the evidence from separate terms by multiplying. The log of a product is the sum of the logs, which is why the score is a sum of per-term weights. Appendix A explains this step by step.

![Line chart: w(t) = ln((N - n_t + 0.5) / (n_t + 0.5)) against n_t for a corpus of 100 documents, with Lucene's ln(1 + ratio) dashed](images/bm25-02-log-ratio-by-rarity.png)

The chart uses the natural log (ln). A logarithm with a different base would also work: it would make all the weights larger or smaller, but their ratios to each other, and so the ranking of the documents, would stay the same. The 0.5 terms are smoothing, so there is never a division by zero or a log of 0, which is not defined. The dashed grey line is the Lucene variant described below.

In short: the higher the *rarity weight*, the more a document's score rises when it contains t. Rare terms have a high *rarity weight*, so a document that matches them is more likely to be relevant to the query.

**One problem: very common terms get a negative weight.** When more documents contain the term than not, the top of the fraction is smaller than the bottom. The fraction is then a number between 0 and 1, and the log of a number between 0 and 1 is negative (Appendix A.2).

A negative weight means that matching a very common term would lower a document's score. Lucene avoids this by adding 1 to the fraction \[2\]. The weight keeps the same benefits, rare terms still score higher than common ones, but it is never negative:

$$
\mathrm{IDF}(t) = \ln\left(1 + \frac{N - n_t + 0.5}{n_t + 0.5}\right)
$$

where:

- **IDF(t)** is Lucene's version of the *rarity weight* of term t.

Adding 1 to the fraction makes the number inside the log always greater than 1, so the log is always positive. For rare terms the fraction is already large, so adding 1 barely changes their weight.

## 5. The saturation weight (the 2-Poisson model)

With the *rarity weight* sorted out in section 4, we now turn to the rest of w(t, D): the *saturation weight*, which answers how much the count of term t in D should be worth. The *rarity weight* only looks at whether a document contains the term or not, and that throws away information: a document that uses a term ten times is probably more about it than one that uses it once.

But a count means little on its own. Whether ten is a lot depends on how often the term appears in other documents. Ideally we would know, for each count, how likely it is that the document is really about the term. Nobody labels documents that way, so this cannot be measured directly. Instead, BM25 turns to statistics: it describes how often a term tends to appear in documents that are about it and in documents that are not, as probabilities, and judges a document's count against those two patterns. The tool for describing such counts is the Poisson distribution.

**The 2-Poisson model.** For any term, split the documents into two kinds: those that are really *about* the concept behind the term, called *elite* documents, and those that only mention it in passing, *non-elite* documents. In each group, *elite* and *non-elite*, the number of times the term appears follows a Poisson distribution, the standard model for counting random events that happen at some average rate \[4\], \[12\]:

$$
P(x) = \frac{\lambda^x e^{-\lambda}}{x!}
$$

where:

- **x** = 0, 1, 2, … is a possible count of events. In our case, x is tf, the number of times the term appears in a document.
- **P(x)** is the probability of seeing exactly x events.
- **λ** (lambda) is the average count of events: in our case, high in *elite *documents, low in *non-elite* documents.
- **x!** is x-factorial, that is 1 · 2 · … · x, with 0! = 1 by definition.

**Why a bigger average stretches the curve.** Think of typos per page in a book. A carefully edited book averages 0.5 typos per page: most pages have none, a few have one, and almost none have more. A hastily edited book averages 6 typos per page: pages typically have somewhere between 4 and 8, and a few have 2 or 10. Counts cannot go below 0, so a small average squeezes almost everything against 0. A larger average leaves room on both sides, so the counts spread out.

![Four panels: Poisson probabilities P(x) for averages 0.5, 1, 3 and 6, each with the average and the band average plus or minus the square root of the average](images/bm25-03-poisson-by-lambda.png)

Each panel shows the Poisson distribution for one average λ. The dashed line marks the average, and the shaded band marks the typical range. As λ grows, the peak moves right and the band widens. The width follows a simple rule: the typical distance of a count from its average, called the standard deviation, is the square root of the average.

$$
\sigma = \sqrt{\lambda}
$$

where:

- **σ** (sigma) is the standard deviation: how far a typical count lies from the average.
- **λ** is the average count.

For example, an average of 1 gives a typical spread of about ±1, and an average of 9 gives about ±3.

The two kinds of documents in the 2-Poisson model are simply two of these curves, one with a small λ and one with a larger λ.

![Grouped bars: share of elite and non-elite documents containing a term 0 to 8 times, Poisson with averages 3 and 0.2](images/bm25-04-elite-vs-non-elite.png)

The two kinds look very different. A non-elite document almost never contains the term, while an elite document typically contains it a few times. So a higher count is evidence that a document is elite, and therefore more likely to be relevant.

**Why we care about the Poisson model.** What BM25 needs from tf is an answer to one question: how much should a document's score rise when a term appears 1, 2, 5 or 20 times? The 2-Poisson model answers it. Comparing the two curves for a given count tells us how much more likely the document is to be elite, and so how much weight that count deserves. Ideally, we would compute this exact weight for every term. As the next paragraph shows, that is not feasible in practice. But the model still tells us what the weight looks like as tf grows. So if we find a simple function that we *can* calculate and that behaves the same way, we can use it as a good approximation. That is the plan BM25 follows.

**Why the exact weight cannot be calculated.** Turning this model into a term weight needs, for every term in the collection, three numbers we do not know: the average count in elite documents, the average count in the non-elite documents, and the share of documents that are elite. Nothing in the collection says which documents are elite, so these numbers cannot be estimated reliably, and the exact formula is not used in practice \[12\].

**What we can use: the key features.** Even without the exact weight, we know how it behaves: it is 0 when tf = 0, it only goes up as tf grows, and it levels off at a ceiling. The ceiling is there because once a term appears often enough, the document is clearly elite for it, and further occurrences add no new evidence, so the score stops growing. BM25 replaces the exact weight with a simpler function that keeps those three features \[10\]. This function is the **saturation weight**:

$$
\frac{\mathrm{tf}(t,D)\thinspace(k_1 + 1)}{\mathrm{tf}(t,D) + k_1}
$$

where:

- **tf(t, D)** is how many times term t occurs in document D, its term frequency.
- **k₁** is a tuning parameter, a positive number such as 1.2. It decides how quickly extra occurrences stop adding much, as explained below.

**How to read the saturation weight.** Write tf for tf(t, D) and split it into two parts:

$$
\frac{\mathrm{tf}\thinspace(k_1 + 1)}{\mathrm{tf} + k_1} = (k_1 + 1) \cdot \frac{\mathrm{tf}}{\mathrm{tf} + k_1}
$$

**The fraction tf / (tf + k₁) does the saturating.** It is always between 0 and 1. While tf is small compared with k₁, it grows almost in step with tf. Once tf is large compared with k₁, one more occurrence barely changes it, and it creeps toward 1 without reaching it.

**What k₁ means.** When tf equals k₁, the fraction is exactly one half, so the *saturation weight* is halfway to its ceiling:

$$
\mathrm{tf} = k_1: \quad \frac{k_1}{k_1 + k_1} = \frac{1}{2}
$$

So a small k₁ means the value is close to its ceiling after just a few occurrences, and a large k₁ means it keeps growing for longer.

**The factor k₁ + 1 sets the scale.** Since the fraction portion is always between 0 and 1, the size of the whole *saturation weight* is set by the factor k₁ + 1 in front of it. That factor is chosen so that a single occurrence scores exactly 1: when tf = 1, the denominator becomes 1 + k₁, and k₁ + 1 cancels it, whatever value k₁ has:

$$
\mathrm{tf} = 1: \quad \frac{1 \cdot (k_1 + 1)}{1 + k_1} = 1
$$

And because the fraction approaches 1, the whole value approaches k₁ + 1. That is the ceiling: the most that any number of occurrences can contribute.

Worked values with k₁ = 1.2, so the ceiling is 2.2:

$$
\begin{aligned}
\mathrm{tf} = 1: &\quad \frac{1 \times 2.2}{1 + 1.2} = 1 \cr
\mathrm{tf} = 2: &\quad \frac{2 \times 2.2}{2 + 1.2} \approx 1.38 \cr
\mathrm{tf} = 5: &\quad \frac{5 \times 2.2}{5 + 1.2} \approx 1.77 \cr
\mathrm{tf} = 10: &\quad \frac{10 \times 2.2}{10 + 1.2} \approx 1.96 \cr
\mathrm{tf} = 100: &\quad \frac{100 \times 2.2}{100 + 1.2} \approx 2.17
\end{aligned}
$$

Going from 1 to 2 occurrences adds 0.38, while going from 10 to 100 occurrences adds only 0.21.

![Line chart: tf(k1 + 1) / (tf + k1) for k1 = 0.5, 1.2 and 3 with their ceilings, compared with the raw count](images/bm25-05-tf-saturation.png)

The two extremes:

- **k₁ = 0:** every term that appears at least once scores 1, however often it appears. Only presence counts.
- **Very large k₁:** the *saturation weight* grows almost in proportion to tf, like a raw count, with no saturation.
- **Typical values:** 1.2 to 2.0 \[12\].

**How close is the approximation?** The chart compares the exact 2-Poisson weight, computed with illustrative values, with the BM25 function. Both are scaled so that their ceiling is 1.

![Line chart: exact 2-Poisson weight versus the BM25 function tf / (tf + k1), both scaled to a ceiling of 1](images/bm25-06-exact-vs-bm25.png)

Both start at 0, only go up, and level off at the same ceiling. The difference is at the start: the exact weight rises slowly for the first one or two occurrences and then quickly, while the BM25 function rises fastest right away. BM25 gives up that detail in exchange for a function with a single parameter, k₁, that can actually be set.

## 6. Length normalization

A long document has higher term counts for two reasons, known as the verbosity and scope hypotheses \[12\]:

- **Verbosity:** the author uses more words to say the same thing. This should be normalized away.
- **Scope:** the document covers more topics. This is legitimate and should not be fully normalized away.

BM25 handles the mix by scaling k₁ according to how long the document is compared with the average:

$$
K = k_1 \left(1 - b + b \cdot \frac{|D|}{\mathrm{avgdl}}\right)
$$

where:

- **K** is the length-adjusted k₁ for document D. It replaces k₁ in the denominator of the *saturation weight* from section 5 only; the k₁ + 1 in the numerator stays as it is.
- **k₁** is the saturation parameter from section 5.
- **b** is the parameter that controls how strongly length is normalized, from 0 to 1.
- **|D|** is the length of document D in tokens.
- **avgdl** is the average document length across the collection.
- **|D| / avgdl** is above 1 for longer-than-average documents and below 1 for shorter ones.

* b = 0: no length normalization.
* b = 1: full normalization.
* b = 0.75: Lucene's default \[2\]. Values from 0.5 to 0.8 are reported to work well in many settings \[12\].

**Why a longer document gets less per occurrence.** The reasoning has three steps.

**Step 1: a longer document gets a larger K.** In the formula for K, only |D| / avgdl changes from one document to the next, and K grows with it. With the usual k₁ = 1.2 and b = 0.75:

$$
\begin{aligned} \text{half the average length:} \quad & K = 1.2 \times (0.25 + 0.75 \times 0.5) = 0.75 \cr \text{average length:} \quad & K = 1.2 \times (0.25 + 0.75 \times 1) = 1.2 \cr \text{twice the average length:} \quad & K = 1.2 \times (0.25 + 0.75 \times 2) = 2.1 \end{aligned}
$$

where:

- **1.2** is k₁.
- **0.25** is 1 − b, and the **0.75** inside the brackets is b.
- **0.5, 1 and 2** are |D| / avgdl for the three documents.

**Step 2: K replaces k₁ in the denominator only.** The *saturation weight* from section 5 becomes the **normalized saturation weight**:

$$
\frac{\mathrm{tf}\thinspace(k_1 + 1)}{\mathrm{tf} + K}
$$

where:

- **tf** is the number of times the term occurs in the document.
- **k₁ + 1** stays in the numerator, so the ceiling is k₁ + 1 for every document, whatever its length. With k₁ = 1.2, as in this example, that is 2.2.
- **K** is the length-adjusted k₁ from step 1.

**Step 3: the larger K slows the growth.** By the same reasoning as for k₁ in section 5, the *normalized saturation weight* is halfway to its ceiling when tf equals K. So the short document is halfway there after 0.75 occurrences, the average one after 1.2 and the long one only after 2.1. For the same count, a larger K makes the denominator larger and the *normalized saturation weight* smaller:

| Document length | K | tf = 1 | tf = 3 | tf = 10 |
| --- | --- | --- | --- | --- |
| Half the average | 0.75 | 1.26 | 1.76 | 2.05 |
| Average | 1.2 | 1.00 | 1.57 | 1.96 |
| Twice the average | 2.1 | 0.71 | 1.29 | 1.82 |

Each entry is tf × 2.2 divided by (tf + K). Note that a single occurrence scores exactly 1 only in a document of average length; the "exactly 1" in section 5 is that case.

**Why this is the right behaviour.** It matches the two reasons from the start of this section:

- **Verbosity.** A long document has more chances to use any word, so three occurrences of "cat" in it are weaker evidence than three in a short document. A larger K pays less for each one.
- **Scope.** The ceiling stays at k₁ + 1 for every length, so a long document that really is about the term can still approach the full score. Length slows it down but does not cap it lower.

## 7. The full formula

Putting the parts together, a term's contribution is its *rarity weight* times its *normalized saturation weight* from section 6:

$$
\begin{aligned} w(t, D) &= \text{rarity weight} \times \text{normalized saturation weight} \cr &= \mathrm{IDF}(t) \cdot \frac{\mathrm{tf}(t,D)\thinspace(k_1 + 1)}{\mathrm{tf}(t,D) + K} \end{aligned}
$$

where:

- **IDF(t)** is the *rarity weight* of t, from section 4.
- **tf(t, D)** is how many times t occurs in D.
- **k₁** is the saturation parameter, from section 5.
- **K** is the length-adjusted k₁ for D, from section 6.

Plugging in K from section 6 and adding up w(t, D) over the query terms, as in section 3, gives the full formula:

$$
\mathrm{score}(D, Q) = \sum_{t \in Q} \mathrm{IDF}(t) \cdot \frac{\mathrm{tf}(t,D)\thinspace(k_1 + 1)}{\mathrm{tf}(t,D) + k_1 \left(1 - b + b \cdot \frac{|D|}{\mathrm{avgdl}}\right)}
$$

where:

- **score(D, Q)** is the relevance score of document D for query Q.
- **t ∈ Q** under the Σ means the expression is worked out once for each query term t₁, t₂, …, tₙ and the results are added, w(t₁, D) + w(t₂, D) + … + w(tₙ, D), as in section 3.
- **IDF(t)** is the *rarity weight* of t, from section 4.
- **tf(t, D)** is how many times t occurs in D.
- **k₁** is the saturation parameter, from section 5.
- **b** is the length normalization parameter, from section 6.
- **|D|** is the length of D in tokens.
- **avgdl** is the average document length across the collection.
- Everything after **IDF(t) ·** is the *normalized saturation weight* with K written out, and the whole product is w(t, D).

Defaults: k₁ = 1.2, b = 0.75, as in Lucene \[2\].

**An optional extra: repeated query terms.** Everything so far looks at the document: how rare the term is and how often it appears in D. The query is treated as a plain list in which every term counts once. But a query can repeat a term, especially a long query, such as a paragraph pasted in as the search. A term the query mentions three times probably matters more to the searcher than one it mentions once.

The original version of BM25, as published for the Okapi system \[10\], \[11\], handles this with a third factor, the **query weight**. It has the same shape as the *saturation weight*, but it is applied to the term's count in the query instead of its count in the document:

$$
\frac{(k_3 + 1)\thinspace qtf}{k_3 + qtf}
$$

where:

- **qtf** is how many times term t appears in the query.
- **k₃** plays the role of k₁ for the query: it controls how quickly repeated query terms saturate.

For a term that appears once in the query, the *query weight* is exactly 1, by the same cancellation as for the *saturation weight* in section 5, so short queries without repeats are unaffected. With it, a term's contribution becomes *rarity weight* × *normalized saturation weight* × *query weight*. Most implementations leave it out, or simply let a repeated query term count once per occurrence; a very large k₃ gives that same result.

## 8. Worked example

The collection below has had its stopwords removed and is not stemmed (both terms are explained in section 2). N = 3 and avgdl = 11/3 ≈ 3.667. The query is "cat mat", with k₁ = 1.2 and b = 0.75.

| Doc | Tokens | \|D\| |
| --- | --- | --- |
| D1 | cat sat mat | 3 |
| D2 | dog sat log | 3 |
| D3 | cat cat dog pet friend | 5 |

**Step 1. IDF values:**

$$
\begin{aligned}
\mathrm{IDF}(\text{cat}) &= \ln\left(1 + \frac{3 - 2 + 0.5}{2 + 0.5}\right) = \ln(1.6) \approx 0.470 \cr
\mathrm{IDF}(\text{mat}) &= \ln\left(1 + \frac{3 - 1 + 0.5}{1 + 0.5}\right) = \ln(2.667) \approx 0.981
\end{aligned}
$$

**Step 2. Length-adjusted k₁, K, for each document:**

$$
\begin{aligned}
K_{D1} &= 1.2 \times \left(0.25 + 0.75 \times \frac{3}{3.667}\right) \approx 1.036 \cr
K_{D3} &= 1.2 \times \left(0.25 + 0.75 \times \frac{5}{3.667}\right) \approx 1.527
\end{aligned}
$$

**Step 3. Per-term weights w(t, D):**

$$
\begin{aligned}
w(\text{cat}, D1) &= 0.470 \times \frac{1 \times 2.2}{1 + 1.036} \approx 0.508 \cr
w(\text{mat}, D1) &= 0.981 \times \frac{1 \times 2.2}{1 + 1.036} \approx 1.060 \cr
w(\text{cat}, D3) &= 0.470 \times \frac{2 \times 2.2}{2 + 1.527} \approx 0.586
\end{aligned}
$$

**Step 4. Totals:**

| Doc | w(cat, D) | w(mat, D) | score(D, Q) |
| --- | --- | --- | --- |
| D1 | 0.508 | 1.060 | **1.567** |
| D3 | 0.586 | 0 | **0.586** |
| D2 | 0 | 0 | **0** |

Three things to notice:

- **Saturation:** "cat" appears twice in D3, but its *normalized saturation weight* is 1.247, not double D1's 1.080.
- **Length normalization:** D3 is longer than average, which lowers its score further.
- **IDF:** the rare term "mat" is worth about twice as much as "cat".

## 9. Variants worth knowing

- **BM25F** \[13\]: real documents often have parts, or *fields*, such as a title, a body and anchor text (the words other pages use when they link to it). A word in the title usually says more than the same word in the body. A common shortcut is to score each field as its own small document and add the scores. But then each field gives the term its own *saturation weight*, so a term that appears once in each of three fields collects three full "first occurrence" scores. BM25F instead adds up the counts from all fields first, giving more weight to the more important fields, and puts that total through the *saturation weight* once.
- **BM25+** \[5\]: adds a small constant δ (about 1.0) to the *normalized saturation weight* whenever the term is present. This stops very long documents that contain a term from scoring barely above documents that don't contain it.
- **BM25L** \[6\]: another fix for the same problem as BM25+. In a very long document, the length adjustment from section 6 makes the term's count look tiny, so its *normalized saturation weight* ends up close to 0 even though the term is there. BM25L first scales the count down by how much longer than average the document is (the same adjustment that b controls in section 6), giving a length-normalized count. It then adds a small constant δ (about 0.5) to that count, and only then puts it through the *saturation weight*. The shift lifts small counts the most, so a term that is present in a long document always counts clearly more than an absent one, while large counts, already near the ceiling, barely change. The difference from BM25+ is where the constant goes: BM25+ adds it after the *saturation weight*, BM25L adds it to the count before.

## Appendix A. Logarithms and multiplying probabilities

### A.1 What a logarithm is

A logarithm answers the question: *what power do I raise the base to, to get this number?*

$$
\log_b(x) = y \quad \Longleftrightarrow \quad b^{\thinspace y} = x
$$

where:

- **b** is the base, a positive number other than 1, for example 10.
- **x** is the number you take the log of.
- **y** is the result: the power that turns b into x.

With base 10:

$$
\begin{aligned}
\log_{10}(1000) &= 3 &&\text{because } 10^3 = 1000 \cr
\log_{10}(10) &= 1 &&\text{because } 10^1 = 10 \cr
\log_{10}(1) &= 0 &&\text{because } 10^0 = 1 \cr
\log_{10}(0.01) &= -2 &&\text{because } 10^{-2} = 0.01
\end{aligned}
$$

### A.2 The graph of the logarithm

![Graph of y = log10(x) for x from 0.05 to 10, marking log10(0.1) = -1, log10(1) = 0 and log10(10) = 1](images/bm25-07-log10-graph.png)

- **Domain:** x > 0. The log of 0 or of a negative number does not exist, because no power of a positive base gives 0 or a negative number.
- **Range:** all real numbers. As x approaches 0 the log falls without limit, and as x grows the log rises without limit.
- **log(1) = 0** for every base, because b⁰ = 1. The log is negative for 0 < x < 1 and positive for x > 1.
- **Increasing:** if a > b, then log(a) > log(b).
- **Grows slowly:** each time x is multiplied by 10, log₁₀(x) goes up by only 1.

### A.3 Laws of logarithms

**Power rule: an exponent becomes a multiplier.**

$$
\log_b(x^k) = k \cdot \log_b(x)
$$

where:

- **x** is a positive number.
- **k** is any real number, the exponent.

Why it holds: write x as a power of b, then use the exponent rule (bᵖ)ᵏ = bᵖᵏ.

$$
\begin{aligned}
x &= b^p && \text{so } \log_b(x) = p \cr
x^k &= \left(b^p\right)^k = b^{p \cdot k} && \text{exponent rule} \cr
\log_b(x^k) &= p \cdot k && \text{definition of the logarithm} \cr
&= k \cdot \log_b(x) && \text{since } p = \log_b(x)
\end{aligned}
$$

Example:

$$
\log_{10}(1000) = \log_{10}(10^3) = 3 \cdot \log_{10}(10) = 3 \cdot 1 = 3
$$

**Product rule: a product becomes a sum.**

$$
\log_b(x \cdot y) = \log_b(x) + \log_b(y)
$$

where:

- **x** and **y** are positive numbers.

Why it holds: write x and y as powers of b.

$$
\begin{aligned}
x &= b^p, \quad y = b^q \cr
x \cdot y &= b^p \cdot b^q = b^{p+q} \cr
\log_b(x \cdot y) &= p + q = \log_b(x) + \log_b(y)
\end{aligned}
$$

Example:

$$
\begin{aligned}
\log_{10}(100 \cdot 1000) &= \log_{10}(100) + \log_{10}(1000) = 2 + 3 = 5 \cr
100 \cdot 1000 &= 100{,}000 = 10^5
\end{aligned}
$$

The product rule works for any number of factors:

$$
\begin{aligned} \log_b(x_1 \cdot x_2 \cdots x_n) &= \log_b(x_1) + \log_b(x_2) + \cdots + \log_b(x_n) \cr \log_b\left(\prod_{i=1}^{n} x_i\right) &= \sum_{i=1}^{n} \log_b(x_i) \end{aligned}
$$

where:

- **x₁, …, xₙ** are positive numbers.
- **n** is the number of factors.

**Quotient rule: a division becomes a subtraction.**

$$
\log_b\left(\frac{x}{y}\right) = \log_b(x) - \log_b(y)
$$

Why it holds: dividing by y is the same as multiplying by y⁻¹, so the product rule and the power rule do the work.

$$
\begin{aligned}
\frac{x}{y} &= x \cdot y^{-1} && \text{division as multiplication by } y^{-1} \cr
\log_b\left(\frac{x}{y}\right) &= \log_b\left(x \cdot y^{-1}\right) && \cr
&= \log_b(x) + \log_b\left(y^{-1}\right) && \text{product rule} \cr
&= \log_b(x) + (-1) \cdot \log_b(y) && \text{power rule with } k = -1 \cr
&= \log_b(x) - \log_b(y) &&
\end{aligned}
$$

Example:

$$
\log_{10}\left(\frac{1000}{10}\right) = \log_{10}(1000) - \log_{10}(10) = 3 - 1 = 2
$$

### A.4 The natural logarithm and changing the base

So far everything used base 10, because powers of 10 are easy to check by eye. In practice the most common base is e ≈ 2.718, and the logarithm with that base is called the **natural logarithm**, written ln. Like π, e is an irrational number (its decimals never end or repeat) that keeps appearing in nature and across mathematics.

**Why switch to base e:**

- **It is the default in code.** `math.log` in Python, `Math.log` in JavaScript and `log` in C, Java and NumPy all mean ln. Base 10 needs a separate function, such as `math.log10`.
- **Nothing important changes.** As shown below, switching base only multiplies every logarithm by the same constant. The shape of the graph, the laws in A.3, and which of two numbers has the larger log all stay the same.

**How to switch:**

A logarithm in one base can be converted to any other base. Pick any base a that you already know how to compute, such as 10, e or 2:

$$
\log_b(x) = \frac{\log_a(x)}{\log_a(b)}
$$

where:

- **b** is the base you want the answer in.
- **a** is any base you choose to compute with, a positive number other than 1.
- **x** is a positive number.

Why it holds:

$$
\begin{aligned}
y &= \log_b(x) && \text{the value we want} \cr
b^y &= x && \text{definition of the logarithm} \cr
\log_a(b^y) &= \log_a(x) && \text{take } \log_a \text{ of both sides} \cr
y \cdot \log_a(b) &= \log_a(x) && \text{power rule} \cr
y &= \frac{\log_a(x)}{\log_a(b)} && \text{divide by } \log_a(b)
\end{aligned}
$$

Nothing in these steps depends on which base a is.

Example: find log₂(8), computing it with two different choices of a. Since 2³ = 8, the answer should be 3.

$$
\begin{aligned}
a = 10: \quad \log_2(8) &= \frac{\log_{10}(8)}{\log_{10}(2)} \approx \frac{0.903}{0.301} = 3 \cr
a = e: \quad \log_2(8) &= \frac{\ln(8)}{\ln(2)} \approx \frac{2.079}{0.693} = 3
\end{aligned}
$$

Both choices give the same answer.

e is simply the most common choice for a, because every programming language provides the base-e logarithm, ln. With a = e the formula reads:

$$
\log_b(x) = \frac{\ln(x)}{\ln(b)}
$$

The conversion works in any direction, for example from base 10 to base e:

$$
\ln(x) = \frac{\log_{10}(x)}{\log_{10}(e)}
$$

Once both bases are chosen, log\_a(b) is a fixed number, so changing the base multiplies every logarithm by the same constant, 1 / log\_a(b).

### A.5 Multiplying probabilities

The probability that two events A and B both happen is:

$$
P(A \text{ and } B) = P(A) \cdot P(B \mid A)
$$

where:

- **P(A)** is the probability that A happens.
- **P(B | A)** is the probability that B happens, given that A has happened.

Two events are **independent** when one happening does not change the chance of the other:

$$
P(B \mid A) = P(B)
$$

Then the probabilities simply multiply:

$$
P(A \text{ and } B) = P(A) \cdot P(B)
$$

For n independent events A₁, …, Aₙ, the probability that all of them happen is the product of their probabilities. Taking the log and using the product rule turns that product into a sum:

$$
\begin{aligned} \log P(A_1 \text{ and } \dots \text{ and } A_n) &= \log\left(P(A_1) \cdot P(A_2) \cdots P(A_n)\right) \cr &= \log P(A_1) + \log P(A_2) + \cdots + \log P(A_n) \cr &= \sum_{i=1}^{n} \log P(A_i) \end{aligned}
$$

where:

- **P(Aᵢ)** is the probability of event i.
- Each P(Aᵢ) is between 0 and 1, so each log P(Aᵢ) is 0 or negative.
- **n** is the number of events.

### A.6 A simple example

Three independent events: a coin lands heads, a die shows 6, and a card drawn from a deck is a heart.

| Event | Probability | ln(probability) |
| --- | --- | --- |
| Coin lands heads | 1/2 = 0.5 | −0.693 |
| Die shows 6 | 1/6 ≈ 0.167 | −1.792 |
| Card is a heart | 1/4 = 0.25 | −1.386 |
| **All three** | 0.5 · 1/6 · 0.25 = 1/48 ≈ 0.0208 | −0.693 − 1.792 − 1.386 = **−3.871** |

Check:

$$
\ln\left(\frac{1}{48}\right) = -\ln(48) \approx -3.871
$$

Multiplying the probabilities and then taking the log gives the same result as adding the logs.

The power rule shows up when the same event repeats. Three coins all landing heads:

$$
\begin{aligned}
P &= \left(\frac{1}{2}\right)^3 = \frac{1}{8} \cr
\ln\left(\left(\frac{1}{2}\right)^3\right) &= 3 \cdot \ln\left(\frac{1}{2}\right) = 3 \cdot (-0.693) = -2.079 = \ln\left(\frac{1}{8}\right)
\end{aligned}
$$

## Appendix B. Zero-shot evaluation

A system is tested **zero-shot** when it is used on a kind of data it was never trained or tuned on, with no examples from that domain at all. It gets "zero shots" at learning the new task before it is measured.

In search, a neural retriever is usually trained on one large dataset, typically MS MARCO, a collection of web search questions. A zero-shot test then runs the same model, unchanged, on very different collections: biomedical papers, financial questions, tweets, fact-checking claims and so on. The BEIR benchmark does exactly this, across 18 datasets, with no training on any of them \[14\].

BM25 does well in this setting because it has nothing to train. It has no learned parameters, only term counts, collection statistics and the two settings k₁ and b, so it behaves the same way on any collection. In the BEIR results, many neural models that beat BM25 on the data they were trained on fell behind it on unfamiliar domains \[14\]. That is why BM25 is still the baseline that every new retriever is expected to beat.

## References

In the text, \[n\] refers to entry n below. Entries are listed alphabetically. Entries without a link are papers whose details were confirmed through citing papers, but which have no open copy linked here.

&#91;1\] Amati, G. (2018). BM25. In L. Liu & M. T. Özsu (Eds.), *Encyclopedia of Database Systems*. Springer. [link](https://rd.springer.com/referenceworkentry/10.1007/978-1-4614-8265-9_921)

&#91;2\] Apache Lucene. *BM25Similarity* (API documentation, Lucene 10.4.0). [link](https://lucene.apache.org/core/10_4_0/core/org/apache/lucene/search/similarities/BM25Similarity.html)

&#91;3\] Elastic. *Practical BM25 – Part 1: How shards affect relevance scoring in Elasticsearch* (blog). [link](https://www.elastic.co/blog/practical-bm25-part-1-how-shards-affect-relevance-scoring-in-elasticsearch)

&#91;4\] Harter, S. P. (1975). A probabilistic approach to automatic keyword indexing. *Journal of the American Society for Information Science*, 26, 197–206 and 280–289.

&#91;5\] Lv, Y., & Zhai, C. (2011). Lower-bounding term frequency normalization. *CIKM 2011*, 7–16. [doi](https://doi.org/10.1145/2063576.2063584)

&#91;6\] Lv, Y., & Zhai, C. (2011). When documents are very long, BM25 fails! *SIGIR 2011*, 1103–1104.

&#91;7\] Robertson, S. E. (1977). The probability ranking principle in IR. *Journal of Documentation*, 33(4), 294–304. [doi](https://doi.org/10.1108/eb026647)

&#91;8\] Robertson, S. E. (1997). Overview of the Okapi projects. *Journal of Documentation*, 53(1), 3–7. [doi](https://doi.org/10.1108/EUM0000000007186)

&#91;9\] Robertson, S. E., & Spärck Jones, K. (1976). Relevance weighting of search terms. *Journal of the American Society for Information Science*, 27(3), 129–146. [doi](https://doi.org/10.1002/asi.4630270302)

&#91;10\] Robertson, S. E., & Walker, S. (1994). Some simple effective approximations to the 2-Poisson model for probabilistic weighted retrieval. *SIGIR 1994*, 232–241. [pdf](https://www.staff.city.ac.uk/~sbrp622/papers/robertson_walker_sigir94.pdf)

&#91;11\] Robertson, S. E., Walker, S., Jones, S., Hancock-Beaulieu, M., & Gatford, M. (1994). Okapi at TREC-3. *Proceedings of the Third Text REtrieval Conference (TREC-3)*, 109–126. [link](https://www.microsoft.com/en-us/research/publication/okapi-at-trec-3)

&#91;12\] Robertson, S., & Zaragoza, H. (2009). The probabilistic relevance framework: BM25 and beyond. *Foundations and Trends in Information Retrieval*, 3(4), 333–389. [pdf](https://staff.city.ac.uk/~sbrp622/papers/foundations_bm25_review.pdf) · [doi](https://doi.org/10.1561/1500000019)

&#91;13\] Robertson, S. E., Zaragoza, H., & Taylor, M. (2004). Simple BM25 extension to multiple weighted fields. *CIKM 2004*, 42–49. [doi](https://doi.org/10.1145/1031171.1031181)

&#91;14\] Thakur, N., Reimers, N., Rücklé, A., Srivastava, A., & Gurevych, I. (2021). BEIR: A heterogeneous benchmark for zero-shot evaluation of information retrieval models. *NeurIPS 2021 Datasets and Benchmarks Track*. [arXiv](https://arxiv.org/abs/2104.08663)
