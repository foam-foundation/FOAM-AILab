# Search Ranking Demystified

**The Great Log scores a hat trick: the high-school math behind every search box (and the BM25 formula it builds)**

*By Vesna Urosev* · [![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/) · Also available as a [PDF](BM25-Demystified.pdf)

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->
**Table of Contents**  *generated with [DocToc](https://github.com/thlorenz/doctoc)*

- [1. Introduction](#1-introduction)
- [2. Notation](#2-notation)
- [3. Why "the" is worthless: the rarity weight](#3-why-the-is-worthless-the-rarity-weight)
- [4. Why the tenth "cat" counts less: the saturation weight](#4-why-the-tenth-cat-counts-less-the-saturation-weight)
- [5. Why long documents don't win: length normalization](#5-why-long-documents-dont-win-length-normalization)
- [6. Adding up the evidence: why the score is a sum](#6-adding-up-the-evidence-why-the-score-is-a-sum)
- [7. The full formula](#7-the-full-formula)
- [8. Worked example: back to the opening puzzle](#8-worked-example-back-to-the-opening-puzzle)
- [9. Variants worth knowing](#9-variants-worth-knowing)
- [Appendix A. Logarithms and multiplying probabilities](#appendix-a-logarithms-and-multiplying-probabilities)
  - [A.1 The logarithm function](#a1-the-logarithm-function)
  - [A.2 Laws of logarithms](#a2-laws-of-logarithms)
  - [A.3 The natural logarithm and changing the base](#a3-the-natural-logarithm-and-changing-the-base)
  - [A.4 Multiplying probabilities](#a4-multiplying-probabilities)
  - [A.5 A simple example](#a5-a-simple-example)
- [References](#references)

<!-- END doctoc generated TOC please keep comment here to allow auto update -->

**Before you start.** This guide builds BM25, the search ranking algorithm behind most keyword search engines, up one piece at a time, with a worked example for the key ideas.

- **What you need coming in:** comfort with basic algebra (plugging numbers into a formula, simplifying a fraction), the idea of a function (an input goes in, an output comes out), and simple notation such as subscripts (t₁, t₂).
- **Explained along the way:** search vocabulary such as corpus, term, stopwords and stemming, plus the Σ sum notation (section 2); ratios, logarithms and their graph (section 3); averages, standard deviation and the Poisson distribution (section 4); multiplying probabilities and why logarithms turn a product into a sum (section 6); the laws of logarithms with proofs, the natural log and multiplying probabilities (Appendix A); zero-shot evaluation (section 1).
- **Helpful, but not required:** high-school logarithms and some basic probability or statistics will make sections 3, 4 and 6 and Appendix A feel familiar. If you don't have them, everything is explained when it first appears. No programming is needed.

## 1. Introduction

Imagine a tiny search engine with a collection of just three documents, and you type "a cat on a mat" into its search box:

| Document | Text |
| --- | --- |
| D1 | The cat sat on the mat. |
| D2 | The dog sat on a log. |
| D3 | A cat is a cat, and a dog is a pet and a friend. |

Which one should come first? Most people answer D1 straight away: it is the only one with both words. But why, exactly? D3 says "cat" twice; shouldn't that count for something? D3 is also longer; should that matter? And is "mat", which only one document uses, worth more than "cat", which two documents use?

A search engine has to answer those questions with numbers, for every document and every query. The standard way to do it is a formula called **BM25** ("Best Matching 25"), and it is built almost entirely from math you met at school: ratios, logarithms and probability. This guide builds it up one question at a time:

- **Why is "the" worthless and "mat" valuable?** Ratios and logarithms give each word a *rarity weight* (section 3).
- **Why should the tenth "cat" count less than the first?** Counting with probability gives the *saturation weight* (section 4).
- **Why shouldn't a long document win just by being long?** An average and a ratio adjust for length (section 5).
- **How do the words add up to one score?** Multiplying probabilities, and the law of logarithms that turns a product into a sum (section 6).

Section 7 puts the pieces together, and section 8 comes back to the three documents and works out their scores by hand. None of the math is decoration: each idea is there because ranking needs it.

BM25 builds on an older and simpler scoring idea, **TF-IDF** (term frequency × inverse document frequency). TF-IDF scores a document for a query term by multiplying two things: how often the term appears in the document (its term frequency), and how rare the term is across all the documents being searched (its inverse document frequency). A word like "the" appears almost everywhere and gets almost no weight; a word like "photosynthesis" is rare and gets a lot. Both treat text as a bag of words: word order doesn't matter, only which terms appear and how often. BM25 keeps the same two ingredients, which become its *rarity weight* and *saturation weight*, and improves on plain TF-IDF in two ways:

- **Term frequency saturates.** In plain TF-IDF every occurrence counts the same. In BM25 the 10th occurrence of a word adds much less than the 1st.
- **Document length is normalized in a tunable way.** A long document doesn't win just because it has more words.

BM25 is the default similarity in Lucene \[2\]. Elasticsearch made it the default in version 5.0 \[3\], and Solr and OpenSearch inherit it from Lucene.

**Why it still matters in the age of machine learning.** Neural retrievers, search models trained with machine learning, are usually trained on one large dataset, typically MS MARCO, a collection of web search questions. They can then stumble on material that looks nothing like it, such as biomedical papers, financial questions, tweets or fact-checking claims. Testing a model on that kind of unfamiliar material, with no extra training and no examples from the new domain, is called **zero-shot** evaluation: the model gets "zero shots" at learning the new domain before it is measured. BM25 has nothing to train. It has no learned parameters, only word counts, statistics about the documents and two settings, so it behaves the same way on any collection of documents. In the BEIR benchmark, which tests exactly this across 18 datasets, many neural models that beat BM25 on the data they were trained on fell behind it on unfamiliar domains \[15\]. That is why BM25 is still the baseline every new retriever is expected to beat, and why hybrid systems often run it alongside a neural model. This matters for AI assistants too. In retrieval-augmented generation (RAG), a language model answers from the documents a retriever finds, so it can only be as good as that retrieval, and BM25 is often part of it.

"BM" stands for "best matching" \[1\]. The full name, Okapi BM25, comes from the search engine where it was born. Okapi started in the early 1980s as an online library catalogue in London, then became a research system at City University London, where the team ran it on real databases to study how people actually search \[9\]. Year after year they entered it in the TREC search evaluations, trying one weighting formula after another. BM25 is the one that stuck, introduced at TREC-3 in 1994 \[12\]. It rests on the probabilistic relevance framework that Stephen Robertson, Karen Spärck Jones and colleagues developed from the 1970s onward \[13\].

## 2. Notation

First, a few everyday search words that the rest of the doc uses:

- **Corpus** (plural *corpora*)**:** the full set of documents being searched. Some texts call it the **collection**; this doc says corpus.
- **Document:** one item in the corpus that can be returned as a result, such as a web page, an article or a product description.
- **Query:** the text the user searches with.
- **Text analysis:** the steps that turn raw text into a list of terms. The same steps are applied to documents and to queries.
- **Token:** one piece of text after splitting, usually a word. "The cats sat" gives three tokens: the, cats, sat.
- **Stopwords:** very common words such as "the", "a" and "of", which carry little meaning on their own. Some systems remove them during text analysis.
- **Stemming:** cutting words down to a shared root, so that "cats" becomes "cat" and "running" becomes "run". **Lemmatization** does the same job with a dictionary, so it can also turn "mice" into "mouse".
- **Term:** a token after text analysis. Terms are the units BM25 counts and scores.

<details>
<summary><b>Side note: stemming in practice</b></summary>

Most stemmers work by rules, not by understanding. The classic one, the Porter stemmer \[7\], strips common English endings in a few passes, so "connected", "connecting" and "connection" all become "connect". This is fast and needs no dictionary, but the rules are blunt. They can merge words that mean different things, as when "universe" and "university" both become "univers", and they miss irregular forms such as "ran" and "run". The trade-off is the usual one in search: stemming finds more of the matching documents, at the price of a few wrong matches.

</details>

Every symbol used later in the doc is defined in the table below, so you can come back to it whenever a formula is unclear.

| Symbol | Meaning | Example |
| --- | --- | --- |
| Q | The query, treated as a list of terms after text analysis | "a cat on a mat" → \[cat, mat\] |
| D | One document being scored | "The cat sat on the mat." |
| t | One term (a word after analysis) | cat |
| t ∈ Q | "t is a term of the query"; the ∈ sign means "is an element of" | cat ∈ Q |
| Σ | Sum: a short way of writing x₁ + x₂ + … + xₙ | Σ over t ∈ Q of w(t, D) = w(cat, D) + w(mat, D) |
| w(t, D) | The weight, or contribution, of term t to document D's score: how much evidence of relevance that one term gives for that one document | w(cat, D1) = 0.508 |
| score(D, Q) | The final relevance score of document D for query Q | score(D1, Q) = 1.567 |
| N | Total number of documents in the corpus | 3 |
| n\_t | Document frequency: how many documents contain t at least once | n\_cat = 2 |
| tf(t, D) | Term frequency: how many times t occurs in D (just tf when t and D are clear) | tf(cat, D3) = 2 |
| \|D\| | Length of D in tokens, after text analysis | 5 |
| avgdl | Average document length across the corpus | 3.667 |
| k₁ | Tuning parameter for how fast term frequency saturates, typically 1.2 to 2.0 | 1.2 |
| b | Tuning parameter for how strongly length is normalized, from 0 to 1 | 0.75 |
| IDF(t) | Inverse document frequency, also called the *rarity weight*: how rare, and therefore informative, term t is | IDF(mat) = 0.981 |

**The heart of BM25 is w(t, D):** how much one term t contributes to the score of one document D. This guide builds it up one part at a time.

$$
w(t, D) = \text{rarity weight} \times \text{normalized saturation weight}
$$

where:

- **w(t, D)** is the contribution of term t to document D's score.
- **Rarity weight:** how rare term t is across the corpus (covered in section 3).
- **Saturation weight:** how much the count of term t in D is worth, growing less with each extra occurrence (covered in section 4).
- **Length normalization:** adjusts the *saturation weight* for the length of D, which gives the *normalized saturation weight* (covered in section 5).

**Meet the starting lineup.** Think of w(t, D) as a hockey team with three players, each with a job:

- **Rarity weight, the sniper:** scores big on rare chances, like the word "mat", and barely bothers with easy ones, like "the".
- **Saturation weight, the defence:** stops a word that repeats ten times from running up the score.
- **Length normalization, the referee:** makes sure a long document does not win just by being long.

![Illustration: three hockey figures seen from behind: RARITY number 3 (the sniper), SATURATION number 4 (the defence) and a striped referee, LENGTH number 5, for length normalization](images/bm25-12-starting-lineup.png)

Every team needs a star, too. Ours shows up in section 3, and by section 7 it will have scored a hat trick.

## 3. Why "the" is worthless: the rarity weight

If you only record whether a term is present or absent, and assume terms are independent given relevance, you get the Robertson–Spärck Jones (RSJ) weight \[10\]:

$$
w_{RSJ}(t) = \ln \frac{N - n_t + 0.5}{n_t + 0.5}
$$

where:

- **w\_RSJ(t)** is the Robertson–Spärck Jones weight of term t.
- **N** is the total number of documents in the corpus.
- **n\_t** is the number of documents that contain t (its document frequency).
- **0.5** is a smoothing constant added to the top and bottom.

**What the fraction compares.** Leave out the 0.5 for a moment. N − n\_t is the number of documents that do *not* contain t, and n\_t is the number that do. So the fraction says how many documents lack the term for every one document that has it. A rare term gives a big number, and a common term gives a small one.

![Bar chart: documents without t per document with t, for terms found in 1, 10, 25, 50, 75 and 90 of 100 documents](images/bm25-01-ratio-by-rarity.png)

When exactly half the documents contain the term, the two groups are the same size and the ratio is 1.

**Why not use the ratio directly?** The ratio already puts terms in the right order, rare above common, but used as a weight it has two problems:

1. **It explodes as the corpus grows.** A term found in 1 of 100 documents gets a ratio of 99; a term found in 1 of a million documents gets 999,999. A single rare word in the query would swamp everything else. What we would like is a weight that still grows as a term gets rarer, but more and more slowly the rarer it gets, so rare terms count for more without any one of them taking over.
2. **"No evidence" does not stand out.** A term in exactly half the documents tells us nothing, yet its ratio is 1, not 0. What we would like is a weight of 0 for a term that tells us nothing, with only rarer terms scoring above it. Weights like that are easy to read and safe to add up.

Cast your mind back to high-school advanced functions: a whiteboard full of parabolas, exponentials and curves you were sure you would never meet again. One of them, the logarithm, turns out to fix both problems at once.

**A quick refresher: what a logarithm is.** A logarithm answers the question: *what power do I raise the base to, to get this number?*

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
\log_{10}(0.01) &= -2 &&\text{because } 10^{-2} = \frac{1}{10^2} = 0.01
\end{aligned}
$$

Plotted, the base 10 logarithm looks like this:

![Graph of y = log10(x) for x from just above 0 to 10, falling without limit toward x = 0, marking log10(0.1) = -1, log10(1) = 0 and log10(10) = 1](images/bm25-07-log10-graph.png)

For a more thorough treatment of logarithms, see [Appendix A](#appendix-a-logarithms-and-multiplying-probabilities).

**How the logarithm fixes each problem.**

1. **It compresses the range.** The log grows slowly: multiplying the ratio by 10 only adds a fixed step to its log. With the natural log (ln, explained later in this section), the ratio 99 becomes about 4.6 and the ratio 999,999 about 13.8, so a corpus ten thousand times larger only triples the weight. Rare terms still score higher than common ones, but no single term dominates the query.
2. **It puts "no evidence" at 0.** A term found in exactly half the documents is no evidence either way: as many documents lack it as contain it. The two counts are the same number, and a number divided by itself is 1, so the ratio is 1. The log of 1 is 0, because any number raised to the power 0 is 1 by definition. So a term that shows up in exactly half of the documents gets a weight of 0, and rarer terms, with a ratio above 1, get a positive weight. Terms in more than half the documents have a ratio below 1 and get a negative weight.

**Back to the ratio, now through a log.** The bar chart earlier in this section showed the raw ratio for terms found in 1, 10, 25, 50, 75 and 90 of 100 documents: it ran from 99 for the rarest term down to about 0.1 for the most common. The chart below takes the log of the same ratio, giving the *rarity weight*, for every count from 1 to 99. Compare the two charts. The rarest term, at 99 in the bar chart, now scores about 4. A term in exactly half the documents, at 1 in the bar chart, now sits at 0. And terms in more than half the documents, below 1 in the bar chart, now fall below 0.

![Line chart: w(t) = ln((N - n_t + 0.5) / (n_t + 0.5)) against n_t for a corpus of 100 documents, with Lucene's ln(1 + ratio) dashed](images/bm25-02-log-ratio-by-rarity.png)

**Two last mysteries.** Look back at the formula this section opened with:

$$
w_{RSJ}(t) = \ln \frac{N - n_t + 0.5}{n_t + 0.5}
$$

where:

- **N** is the number of documents in the corpus.
- **n\_t** is the number of documents that contain term t.
- **ln** is the natural logarithm.

Two small mysteries stand between us and the full picture: where the 0.5 comes from, and why the log is ln.

**The mysterious 0.5.** It is there so the formula never breaks. Without it, a term found in no documents would mean dividing by zero, which is not defined, and a term found in every document, because n\_t is then equal to N, would make the top of the fraction 0 and give a ratio of 0, whose log does not exist. Adding 0.5 to both the top and the bottom of the fraction keeps both positive. Because the same small amount goes on both, the value changes only slightly, and a rarer term still always gets the larger weight.

**Why ln?** Recall that a logarithm can have any base b. Earlier we used base 10 because it makes the examples easy to follow: 100 is 10² and 0.01 is 10⁻². For ranking, any base will do, because what matters is how the weights compare to each other, and switching to another base scales them all by the same factor. One popular choice of base is the number e ≈ 2.718. It first turned up in compound interest: grow money at 100% a year, compound it more and more often, and in the limit each dollar becomes e dollars. The logarithm with base e is called the natural logarithm and written ln (Appendix A.3).

Mathematics has a few celebrity numbers, and e is one of them. Its logarithm, ln, will soon earn a nickname of its own.

![Illustration: three hockey players seen from behind, wearing pi, e (jersey LOG) and 99: two famous math numbers and hockey's most famous number](images/bm25-11-famous-numbers.png)

<details>
<summary><b>Side note: why the natural logarithm?</b></summary>

Mathematicians favour base e because it makes calculus simplest: the slope of ln(x) at any point is exactly 1/x. It is also the default in programming: in Python, Java, JavaScript and C, log(x) means ln(x). For ranking, though, the base does not matter, because any two logarithms differ only by a constant factor. The change-of-base rule says:

```math
\log_b(x) = \frac{\ln(x)}{\ln(b)}
```

where:

- **b** is the new base.
- **ln(b)** is a fixed number once b is chosen, for example ln(10) ≈ 2.303.

So switching from ln to log₁₀ divides every weight by the same 2.303. All the weights shrink together, their ratios to each other stay the same, and so does the ranking of the documents.

</details>

**One problem: very common terms get a negative weight.** When more documents contain the term than not, the top of the fraction is smaller than the bottom. The fraction is then a number between 0 and 1, and the log of a number between 0 and 1 is negative (see the graph above).

That brings us to the last mystery in the log chart: the dashed grey line. It is the Lucene variant, which solves exactly this problem.

A negative weight means that matching a very common term would lower a document's score. That clashes with how BM25 builds a score: it adds up one contribution per query term, and every match is meant to add evidence, never take it away. Once negative weights are mixed in, the total no longer tells a clear story. A score of 4 could come from two good matches worth 2 each, or from a strong match worth 6 dragged down by a common word worth −2, and the number alone cannot tell them apart. Worse, a document that matches more of the query's words could end up below one that matches fewer.

Lucene \[2\] avoids this by adding 1 to the fraction. The weight keeps the same benefits, rare terms still score higher than common ones, but it is never negative:

$$
\mathrm{IDF}(t) = \ln\left(1 + \frac{N - n_t + 0.5}{n_t + 0.5}\right)
$$

where:

- **IDF(t)** is Lucene's version of the *rarity weight* of term t.
- **N** is the total number of documents in the corpus.
- **n\_t** is the number of documents that contain t (its document frequency).
- **0.5** is the same smoothing constant as before, added to the top and bottom.

Adding 1 to the fraction makes the number inside the log always greater than 1, so the log is always positive. For rare terms the fraction is already large, so adding 1 barely changes their weight.

**To summarize.** The *rarity weight* measures how much a match on term t says about relevance. It starts from a simple ratio: how many documents lack t for every document that contains it. Taking the log of that ratio keeps rare terms on top without letting any one of them run away, puts a term that tells us nothing at 0. The 0.5 keeps the formula from breaking at the extremes, the choice of base never changes the ranking, and Lucene's version keeps every weight positive, so each match can only add to a score. The higher a term's *rarity weight*, the more a document's score rises when it contains that term, and the more likely that document is to be relevant to the query.

## 4. Why the tenth "cat" counts less: the saturation weight

With the *rarity weight* sorted out in section 3, we now turn to the rest of w(t, D): the *saturation weight*, which answers how much the count of term t in D should be worth. The *rarity weight* only looks at whether a document contains the term or not, and that throws away information: a document that uses a term ten times is probably more about it than one that uses it once.

**A puzzle: are three "cat"s a lot?** Suppose all we know about a document is that it contains "cat" three times. Is it about cats? Documents that really are about cats, such as a cat-care guide, use the word often: say eight times on average. Documents that only mention cats in passing, such as a stock-market report that says the cat is out of the bag, use it rarely: well under once on average. Three is a lot for a passing mention but a little low for a cat article, so the honest answer is "probably about cats, but not for certain". Notice also that ten mentions would not make us much surer than eight: once a count is clearly in cat-article territory, extra mentions add little. That is exactly the shape the *saturation weight* will have.

Ideally we would know, for each count, how likely it is that the document is really about the term. Nobody labels documents that way, so this cannot be measured directly. Instead, BM25 turns to statistics: it describes how often a term tends to appear in documents that are about it and in documents that are not, as probabilities, and judges a document's count against those two patterns. The tool for describing such counts is the Poisson distribution.

**The 2-Poisson model.** For any term, split the documents into two kinds: those that are really *about* the concept behind the term, called *elite* documents, and those that only mention it in passing, *non-elite* documents. In each group, *elite* and *non-elite*, the number of times the term appears follows a Poisson distribution, the standard model for counting random events that happen at some average rate \[4\], \[13\]:

$$
P(x) = \frac{\lambda^x e^{-\lambda}}{x!}
$$

where:

- **x** = 0, 1, 2, … is a possible count of events. In our case, x is tf, the number of times the term appears in a document.
- **P(x)** is the probability of seeing exactly x events.
- **λ** (lambda) is the average count of events: in our case, high in *elite* documents, low in *non-elite* documents.
- **x!** is x-factorial, that is 1 · 2 · … · x, with 0! = 1 by definition.

**A bigger average stretches the curve.** The shape of a Poisson distribution depends only on λ: the larger λ is, the higher the typical count, and the more the counts vary from one case to the next. To get a feel for this, imagine counting the typos on each page of a book:

- **A carefully edited book, λ = 0.5** typos per page: most pages have none, a few have one, and almost none have more.
- **A hastily edited book, λ = 6** typos per page: pages typically have somewhere between 4 and 8, and a few have 2 or 10.

Since counts cannot go below 0, a small λ squeezes almost everything up against 0: the counts can only stray to the right, toward higher values, and rarely get far. A larger λ leaves room on both sides of the average, so the counts can stray left and right, and spread out.

![Four panels: Poisson probabilities P(x) for averages 0.5, 1, 3 and 6, each with the average and the band average plus or minus the square root of the average](images/bm25-03-poisson-by-lambda.png)

Each panel shows the Poisson distribution for one average λ. The dashed line marks the average, and the shaded band marks the typical range. As λ grows, the peak moves right and the band widens. The width follows a simple rule: the typical distance of a count from its average, called the standard deviation, is the square root of the average.

$$
\sigma = \sqrt{\lambda}
$$

where:

- **σ** (sigma) is the standard deviation: how far a typical count lies from the average.
- **λ** is the average count.

For example, an average of 1 gives a typical spread of about ±1, and an average of 9 gives about ±3.

<details>
<summary><b>Side note: death by horse kick</b></summary>

The most famous Poisson data set is about cavalry horses. In 1898, the statistician Ladislaus Bortkiewicz gathered 20 years of records from 10 corps of the Prussian army and counted, for each corps and year, how many soldiers had been killed by a kick from a horse. That gave 200 corps-years and 122 deaths, an average of 122 / 200 = 0.61 deaths per corps per year. Deaths like these are rare, random and independent of each other, which is exactly what the Poisson distribution describes. With λ = 0.61, the Poisson formula predicts the counts almost perfectly:

| Deaths in a corps-year | Observed | Poisson prediction |
| --- | --- | --- |
| 0 | 109 | 108.7 |
| 1 | 65 | 66.3 |
| 2 | 22 | 20.2 |
| 3 | 3 | 4.1 |
| 4 or more | 1 | 0.7 |

Words in a document are not horses, but they share the key property: each occurrence is a small, random event, and what matters is the average rate.

</details>

The two kinds of documents in the 2-Poisson model are simply two of these curves, one with a small λ and one with a larger λ.

![Grouped bars: share of elite and non-elite documents containing a term 0 to 8 times, Poisson with averages 3 and 0.2](images/bm25-04-elite-vs-non-elite.png)

The two kinds look very different. A non-elite document almost never contains the term, while an elite document typically contains it a few times. So a higher count is evidence that a document is elite, and therefore more likely to be relevant.

**Why we care about the Poisson model.** What BM25 needs from tf is an answer to one question: how much should a document's score rise when a term appears 1, 2, 5 or 20 times? The 2-Poisson model answers it. Comparing the two curves for a given count tells us how much more likely the document is to be elite, and so how much weight that count deserves. Ideally, we would compute this exact weight for every term. As the next paragraph shows, that is not feasible in practice. But the model still tells us what the weight looks like as tf grows. So if we find a simple function that we *can* calculate and that behaves the same way, we can use it as a good approximation. That is the plan BM25 follows.

**Why the exact weight cannot be calculated.** Turning this model into a term weight needs, for every term in the corpus, three numbers we do not know: the average count in elite documents, the average count in the non-elite documents, and the share of documents that are elite. Nothing in the corpus says which documents are elite, so these numbers cannot be estimated reliably, and the exact formula is not used in practice \[13\].

**What we can use: the key features.** Even without the exact weight, we know how it behaves: it is 0 when tf = 0, it only goes up as tf grows, and it levels off at a ceiling. The ceiling is there because once a term appears often enough, the document is clearly elite for it, and further occurrences add no new evidence, so the score stops growing. BM25 replaces the exact weight with a simpler function that keeps those three features \[11\]. This function is the **saturation weight**:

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

**The factor k₁ + 1 sets the scale.** The fraction is always between 0 and 1, so the factor in front of it decides how large the whole *saturation weight* can get. k₁ itself is a tuning knob, chosen freely. But the factor in front is not just k₁: it is k₁ + 1, for a neat reason: when tf = 1, the denominator is 1 + k₁, and the factor cancels it. This means a single occurrence scores exactly 1, whatever value k₁ was given:

$$
\mathrm{tf} = 1: \quad \frac{1 \cdot (k_1 + 1)}{1 + k_1} = 1
$$

Now go back to the fraction itself. As tf grows, it overpowers k₁ in the denominator, so tf / (tf + k₁) gets closer and closer to 1. The whole value then gets closer and closer to the factor in front, k₁ + 1. That is the ceiling: the most that any number of occurrences can contribute. So k₁ also sets how high the ceiling is: a larger k₁ gives a higher ceiling.

To see this in numbers, take k₁ = 1.2, the default in Lucene and a common choice in practice. The ceiling is then 1.2 + 1 = 2.2, and the *saturation weight* grows like this:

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

One more interesting point: when tf equals k₁, the fraction is exactly one half, so the *saturation weight* is halfway to its ceiling:

$$
\mathrm{tf} = k_1: \quad \frac{k_1}{k_1 + k_1} = \frac{1}{2}
$$

So a small k₁ means the value is close to its ceiling after just a few occurrences, and a large k₁ means it keeps growing for longer.

![Line chart: tf(k1 + 1) / (tf + k1) for k1 = 0.5, 1.2 and 3 with their ceilings, compared with the raw count](images/bm25-05-tf-saturation.png)

The two extremes:

- **k₁ = 0:** every term that appears at least once scores 1, however often it appears. Only presence counts.
- **Very large k₁:** the *saturation weight* grows almost in proportion to tf, like a raw count, with no saturation.
- **Typical values:** 1.2 to 2.0 \[13\].

**How close is the approximation?** Let's now put the two side by side: the exact weight from the 2-Poisson model, which is what we are trying to approximate, and the simple BM25 function that stands in for it. The chart computes the exact weight with illustrative values, and scales both curves so that their ceiling is 1.

![Line chart: exact 2-Poisson weight versus the BM25 function tf / (tf + k1), both scaled to a ceiling of 1](images/bm25-06-exact-vs-bm25.png)

Both start at 0, only go up, and level off at the same ceiling. The difference is at the start: the exact weight rises slowly for the first one or two occurrences and then quickly, while the BM25 function rises fastest right away. BM25 gives up that detail in exchange for a function with a single parameter, k₁, that can actually be set.

## 5. Why long documents don't win: length normalization

Take a close look at this formula. We have met almost all of it already in section 4. Can you spot the new character?

$$
\frac{\mathrm{tf}(t,D)\thinspace(k_1 + 1)}{\mathrm{tf}(t,D) + K}
$$

Yes: the k₁ in the denominator has been swapped for a capital K. Why the swap, and who is this K? This is where document length normalization comes into play. Here is a spoiler: K never moves the finish line. It only changes how fast a document gets there.

A long document has higher term counts for two reasons, known as the verbosity and scope hypotheses \[13\]:

- **Verbosity:** the author uses more words to say the same thing. This should be normalized away.
- **Scope:** the document covers more topics. This is legitimate and should not be fully normalized away.

BM25 handles the mix by scaling k₁ according to how long the document is compared with the average:

$$
K = k_1 \left(1 - b + b \cdot \frac{|D|}{\mathrm{avgdl}}\right)
$$

where:

- **K** is the length-adjusted k₁ for document D. It replaces k₁ in the denominator of the *saturation weight* formula.
- **k₁** is the saturation parameter.
- **b** is the parameter that controls how strongly length is normalized, from 0 to 1.
- **|D|** is the length of document D in tokens.
- **avgdl** is the average document length across the corpus.
- **|D| / avgdl** is above 1 for longer-than-average documents and below 1 for shorter ones.

* b = 0: no length normalization. Try it in the formula: the bracket becomes 1, so K is just k₁, whatever the document's length.
* b = 1: full normalization. Now the 1 − b term vanishes and only |D| / avgdl is left in the bracket, so K grows in direct proportion to the document's length.
* b = 0.75: somewhere in between, and Lucene's default \[2\]. Values from 0.5 to 0.8 are reported to work well in many settings \[13\].

**Let's play with some numbers.** To get a feel for what K does, take the usual k₁ = 1.2 and b = 0.75, and follow three documents: one half the average length, one exactly average, and one twice the average. Three steps show why the longest of them ends up getting less for each occurrence of a term.

**Step 1: a longer document gets a larger K.** In the formula for K, only |D| / avgdl changes from one document to the next, and K grows with it:

$$
\begin{aligned} \text{half the average length:} \quad & K = 1.2 \times (0.25 + 0.75 \times 0.5) = 0.75 \cr \text{average length:} \quad & K = 1.2 \times (0.25 + 0.75 \times 1) = 1.2 \cr \text{twice the average length:} \quad & K = 1.2 \times (0.25 + 0.75 \times 2) = 2.1 \end{aligned}
$$

where:

- **1.2** is k₁.
- **0.25** is 1 − b, and the **0.75** inside the brackets is b.
- **0.5, 1 and 2** are |D| / avgdl for the three documents.

**Step 2: K replaces k₁ in the denominator only.** The *saturation weight* from section 4 becomes the **normalized saturation weight**, the formula this section opened with:

$$
\frac{\mathrm{tf}\thinspace(k_1 + 1)}{\mathrm{tf} + K}
$$

where:

- **tf** is the number of times the term occurs in the document.
- **k₁ + 1** stays in the numerator, so the ceiling is k₁ + 1 for every document, whatever its length. With k₁ = 1.2, as in this example, that is 2.2.
- **K** is the length-adjusted k₁ from step 1.

**Step 3: the larger K slows the growth.** By the same reasoning as for k₁ in section 4, the *normalized saturation weight* is halfway to its ceiling when tf equals K. So the short document is halfway there after 0.75 occurrences, the average one after 1.2 and the long one only after 2.1. For the same count, a larger K makes the denominator larger and the *normalized saturation weight* smaller:

| Document length | K | tf = 1 | tf = 3 | tf = 10 |
| --- | --- | --- | --- | --- |
| Half the average | 0.75 | 1.26 | 1.76 | 2.05 |
| Average | 1.2 | **1.00** | 1.57 | 1.96 |
| Twice the average | 2.1 | 0.71 | 1.29 | 1.82 |

Each entry is tf × 2.2 divided by (tf + K). Note that a single occurrence scores exactly 1 only in a document of average length.

Plot the three documents for every count from 0 to 20 and the spoiler from the start of this section shows up: all three curves head for the same ceiling, and only the speed differs.

![Line chart: normalized saturation weight against tf for documents at half, equal to and twice the average length; all approach the same ceiling 2.2, the longer ones more slowly](images/bm25-09-normalized-by-length.png)

**Why this is the right behaviour.** It matches the two reasons from the start of this section:

- **Verbosity.** A long document has more chances to use any word, so three occurrences of "cat" in it are weaker evidence than three in a short document. A larger K pays less for each one.
- **Scope.** The ceiling stays at k₁ + 1 for every length, so a long document that really is about the term can still approach the full score. Length slows it down but does not cap it lower.

## 6. Adding up the evidence: why the score is a sum

So far we have built a careful judge for a single word. Section 3 asked how rare the word is, section 4 how often the document uses it, and section 5 made sure a long document does not win just by being long. But people rarely search for just one word. Search for "a cat on a mat": once text analysis has removed the stopwords, "cat" and "mat" are left, and two judges hand in two verdicts for every document, one for each word. How do we turn them into a single score? Add them? Multiply them? Take the best one? The answer is addition, and the reason takes us back to probability and to the logarithm's best trick of all.

**Independent evidence multiplies.** To combine the verdicts, BM25 goes back to its guiding idea: rank documents by how likely they are to be relevant to the query, known as the Probability Ranking Principle \[8\]. Each query word is a piece of evidence about that likelihood, and BM25 assumes the pieces are independent of each other. In probability, the chance that several independent things all happen is the product of their chances (Appendix A.4): two coin flips both land heads with a chance of ½ × ½ = ¼. So the theory combines the evidence from "cat" and from "mat" by multiplying, not adding. **But** there is a catch.

**Why a computer cannot just multiply.** A probability measures how likely something is, on a scale from 0 (it never happens) to 1 (it always happens), so every probability is a number between 0 and 1. Multiplying two such numbers always gives a smaller one: half of a half is a quarter. So the more probabilities we multiply, the smaller the result gets, and it gets tiny very quickly. Take 200 pieces of evidence, each with a probability of 0.01:

$$
0.01^{200} = \left(\frac{1}{100}\right)^{200} = \frac{1}{100^{200}} = \frac{1}{10^{400}} = 10^{-400}
$$

where:

- **0.01** is the probability of one piece of evidence.
- **200** is the number of pieces multiplied together.

A computer stores a number like this in a fixed amount of memory, usually 64 bits, much like scientific notation with only a few digits set aside for the exponent. In that standard format, the smallest positive number it can hold is about 10⁻³²⁴. Anything smaller is silently rounded to 0, so after enough multiplications every document scores exactly 0, and the ranking is lost.

**Logarithms to the rescue, again.** The logarithm already saved the *rarity weight* in section 3, and it has one more trick up its sleeve, its party trick: the log of a product is the sum of the logs (Appendix A.2).

$$
\log(a \times b) = \log(a) + \log(b)
$$

where:

- **a** and **b** are any two positive numbers.
- **log** is a logarithm in any base, the same base throughout.

Try it with base 10. Multiplying 100 by 1,000 becomes adding their logs, 2 and 3:

$$
\log_{10}(100 \times 1000) = \log_{10}(100) + \log_{10}(1000) = 2 + 3 = 5
$$

and indeed 10⁵ = 100,000 = 100 × 1,000.

Before calculators, this is exactly how people multiplied by hand, as the side note below shows.

<details>
<summary><b>Side note: the world before calculators</b></summary>

For more than three centuries, from the early 1600s until pocket calculators arrived in the 1970s, scientists, engineers, navigators and bookkeepers multiplied with exactly this trick. Thick books of log tables listed the logarithm of every number to four or five digits. To multiply two numbers, you looked up their logs, added them by hand, then searched the table for the number whose log was that sum. Here is 2.5 × 3.2 done that way, with five-digit logs:

| Step | Number | log₁₀ |
| --- | --- | --- |
| 1. Look up the first number | 2.5 | 0.39794 |
| 2. Look up the second number | 3.2 | 0.50515 |
| 3. Add the two logs |  | 0.90309 |
| 4. Find the number with that log | 8 | 0.90309 |

Adding two decimals is far quicker and less error-prone than long multiplication, and the bigger the numbers, the bigger the saving.

**The slide rule.** The slide rule turned the log table into a ruler. It has two scales side by side, and on each one a number is marked at a distance from the left end proportional to its log. To multiply, slide the top scale until its 1 sits over the first number on the bottom scale; the answer then sits under the second number. Sliding adds two lengths, and because the lengths are logs, adding them multiplies the numbers. Until the 1970s it was the everyday calculator of engineers and science students.

![Slide rule: the top scale slid right by log 2, so 3 on the top scale sits over 6 on the bottom scale; brackets show log 2 + log 3 = log 6](images/bm25-08-slide-rule.png)

</details>

The same trick tames the runaway product above. Multiplying 0.01 by itself 200 times gives the power 0.01²⁰⁰, and a power is just a product of equal factors, so applying the product rule again and again turns it into the same log added again and again. That gives the product rule's sibling, the power rule (Appendix A.2):

$$
\log(x^n) = n \times \log(x)
$$

where:

- **x** is any positive number.
- **n** is the power: the number of times x is multiplied by itself.

For the runaway product, x = 0.01 and n = 200:

$$
\log_{10}(0.01^{200}) = 200 \times \log_{10}(0.01) = 200 \times (-2) = -400
$$

The answer, −400, is an ordinary number that a computer stores with ease. BM25 uses the same trick on its evidence: take the log of both sides of the product of probabilities:

$$
\ln(p_1 \times p_2 \times \cdots \times p_n) = \ln(p_1) + \ln(p_2) + \cdots + \ln(p_n)
$$

where:

- **p₁, p₂, …, pₙ** are the probabilities from the n pieces of evidence, one for each query word.
- **ln** is the natural logarithm (Appendix A.3).

Taking the log changes the value, of course: the log of a probability is not the probability. But we never needed the value itself, only the order of the documents. The log only goes up when its input goes up (section 3), so a document with a higher probability also has a higher log of it, and the ranking stays exactly the same. Meanwhile the tiny numbers that used to vanish into 0 have become ordinary numbers to add up. So BM25 works in logs, and each query term adds its own amount to the score:

$$
\mathrm{score}(D, Q) = w(t_1, D) + w(t_2, D) + \cdots + w(t_n, D) = \sum_{t \in Q} w(t, D)
$$

where:

- **score(D, Q)** is the relevance score of document D for query Q.
- **Q** is the query, as a list of terms t₁, t₂, …, tₙ.
- **n** is the number of terms in the query.
- **t ∈ Q** means "each term t in the query", so the sum on the right is a short way of writing the sum in the middle.
- **w(t, D)** is the contribution of term t to document D's score.

In words: for each term t in the query Q, compute w(t, D), the contribution of that term to document D, and add them up. A query term that does not appear in D contributes 0. The *rarity weight* from section 3 is a logarithm for the same reason: it is one term's share of that logged total.

## 7. The full formula

Putting the parts together, a term's contribution is its *rarity weight* times its *normalized saturation weight* from section 5:

$$
\begin{aligned} w(t, D) &= \text{rarity weight} \times \text{normalized saturation weight} \cr &= \mathrm{IDF}(t) \cdot \frac{\mathrm{tf}(t,D)\thinspace(k_1 + 1)}{\mathrm{tf}(t,D) + K} \end{aligned}
$$

where:

- **IDF(t)** is the *rarity weight* of t, from section 3.
- **tf(t, D)** is how many times t occurs in D.
- **k₁** is the saturation parameter, from section 4.
- **K** is the length-adjusted k₁ for D, from section 5.

**Where did the log go?** It is still here, tucked inside IDF(t), the *rarity weight* from section 3. Back there, the log scored twice: it tamed the runaway ratio, and it put "no evidence" at 0. In section 6 it scored a third time: it turned the product of evidence into a sum, and because each term's evidence is already on the log scale, the contributions of different terms can simply be added. Three goals from one player: a hat trick for the logarithm, The Great Log of this story.

![Illustration: a hockey player wearing jersey LOG number e shooting past a sad goalie wearing infinity into a net with three pucks, the logarithm's hat trick: tames the ratio, puts no evidence at 0, turns a product into a sum](images/bm25-10-log-hat-trick.png)

**The final score.** The Great Log has left the ice with its hat trick, and now it is time to read the scoreboard: one score per document, built by adding up each query term's contribution. Plug in K from section 5, add up w(t, D) over every query term as in section 6, and you get the full BM25 score:

$$
\mathrm{score}(D, Q) = \sum_{t \in Q} \mathrm{IDF}(t) \cdot \frac{\mathrm{tf}(t,D)\thinspace(k_1 + 1)}{\mathrm{tf}(t,D) + k_1 \left(1 - b + b \cdot \frac{|D|}{\mathrm{avgdl}}\right)}
$$

where:

- **score(D, Q)** is the relevance score of document D for query Q.
- **t ∈ Q** under the Σ means the expression is worked out once for each query term t₁, t₂, …, tₙ and the results are added, w(t₁, D) + w(t₂, D) + … + w(tₙ, D), as in section 6.
- **IDF(t)** is the *rarity weight* of t, from section 3.
- **tf(t, D)** is how many times t occurs in D.
- **k₁** is the saturation parameter, from section 4.
- **b** is the length normalization parameter, from section 5.
- **|D|** is the length of D in tokens.
- **avgdl** is the average document length across the corpus.
- Everything after **IDF(t) ·** is the *normalized saturation weight* with K written out, and the whole product is w(t, D).

Defaults: k₁ = 1.2, b = 0.75, as in Lucene \[2\].

<details>
<summary><b>Side note: repeated query terms</b></summary>

Everything so far looks at the document: how rare the term is and how often it appears in D. The query is treated as a plain list in which every term counts once. But a query can repeat a term, especially a long query, such as a paragraph pasted in as the search. A term the query mentions three times probably matters more to the searcher than one it mentions once.

The original version of BM25, as published for the Okapi system \[11\], \[12\], handles this with a third factor, the **query weight**. It has the same shape as the *saturation weight*, but it is applied to the term's count in the query instead of its count in the document:

```math
\frac{(k_3 + 1)\thinspace qtf}{k_3 + qtf}
```

where:

- **qtf** is how many times term t appears in the query.
- **k₃** plays the role of k₁ for the query: it controls how quickly repeated query terms saturate.

For a term that appears once in the query, the *query weight* is exactly 1, by the same cancellation as for the *saturation weight* in section 4, so short queries without repeats are unaffected. With it, a term's contribution becomes *rarity weight* × *normalized saturation weight* × *query weight*. Most implementations leave it out, or simply let a repeated query term count once per occurrence; a very large k₃ gives that same result.

</details>

## 8. Worked example: back to the opening puzzle

Time to solve the puzzle from the introduction by hand. First, the three documents go through text analysis (section 2), which turns them into terms we can count. The simplest version can be done with a pencil:

1. **Lowercase** everything, so "The" and "the" count as the same word.
2. **Split** the text at spaces and punctuation, so "mat." becomes "mat".
3. **Drop the stopwords**, the little words that appear everywhere and mean little on their own: the, on, a, is, and.

We skip stemming (section 2), so "cats" would stay different from "cat", but these sentences have no such forms anyway. What is left are the tokens in the table below. That gives N = 3 documents and avgdl = 11/3 ≈ 3.667 tokens. The query, "a cat on a mat", goes through the same text analysis and becomes the two terms "cat" and "mat". We use k₁ = 1.2 and b = 0.75.

| Doc | Text | Tokens after text analysis | \|D\| |
| --- | --- | --- | --- |
| D1 | The cat sat on the mat. | cat sat mat | 3 |
| D2 | The dog sat on a log. | dog sat log | 3 |
| D3 | A cat is a cat, and a dog is a pet and a friend. | cat cat dog pet friend | 5 |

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

So the instinct from the introduction was right, and now it has numbers behind it. D1 comes first because it has both words, and the rare "mat" counts for about twice as much as "cat". D3's second "cat" does help, but saturation and its above-average length keep it well behind. D2 shares no word with the query and scores 0.

## 9. Variants worth knowing

- **BM25F** \[14\]: search engines often store a document as several named **fields**, like the boxes of a form: a title, a body, a URL, and anchor text, the words other pages use when they link to it, which is not even part of the page itself. A word in the title usually says more than the same word in the body. A common shortcut is to score each field as its own small document and add the scores. But then each field gives the term its own *saturation weight*, so a term that appears once in each of three fields collects three full "first occurrence" scores. BM25F instead adds up the counts from all fields first, giving more weight to the more important fields, and puts that total through the *saturation weight* once.
- **BM25+** \[5\]: adds a small constant δ (about 1.0) to the *normalized saturation weight* whenever the term is present. This stops very long documents that contain a term from scoring barely above documents that don't contain it.
- **BM25L** \[6\]: another fix for the same problem as BM25+. In a very long document, the length adjustment from section 5 makes the term's count look tiny, so its *normalized saturation weight* ends up close to 0 even though the term is there. BM25L first scales the count down by how much longer than average the document is (the same adjustment that b controls in section 5), giving a length-normalized count. It then adds a small constant δ (about 0.5) to that count, and only then puts it through the *saturation weight*. The shift lifts small counts the most, so a term that is present in a long document always counts clearly more than an absent one, while large counts, already near the ceiling, barely change. The difference from BM25+ is where the constant goes: BM25+ adds it after the *saturation weight*, BM25L adds it to the count before.

## Appendix A. Logarithms and multiplying probabilities

This appendix gathers the mathematics behind sections 3 and 6 in one place, in the order a math textbook would present it: the logarithm function and its graph, the laws of logarithms with short proofs, the natural log, and multiplying probabilities.

### A.1 The logarithm function

**Definition.** For a base b with b > 0 and b ≠ 1, the logarithm of x to base b is the power that b must be raised to in order to give x:

$$
y = \log_b(x) \iff b^y = x
$$

where:

- **b** is the base.
- **x** is the number you take the log of.
- **y** is the logarithm of x to base b.
- **⟺** means "if and only if": each statement holds exactly when the other does.

**Graph.** For base 10:

![Graph of y = log10(x) for x from just above 0 to 10, falling without limit toward x = 0, marking log10(0.1) = -1, log10(1) = 0 and log10(10) = 1](images/bm25-07-log10-graph.png)

**Properties.** For any base greater than 1, which covers every base used in this guide:

- **Domain:** x > 0. The log of 0 or of a negative number does not exist, because no power of a positive base gives 0 or a negative number.
- **Range:** all real numbers. As x approaches 0 the log falls without limit, and as x grows the log rises without limit.
- **Zero:** log(1) = 0 for every base, because b⁰ = 1. The log is negative for 0 < x < 1 and positive for x > 1.
- **Increasing:** if u > v > 0, then log(u) > log(v).
- **Grows slowly:** each time x is multiplied by the base, the log goes up by only 1. With base 10, multiplying x by 10 adds 1 to log₁₀(x).

### A.2 Laws of logarithms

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

### A.3 The natural logarithm and changing the base

So far everything used base 10, because powers of 10 are easy to check by eye. In practice the most common base is e ≈ 2.718, and the logarithm with that base is called the **natural logarithm**, written ln. Like π, e is an irrational number (its decimals never end or repeat) that keeps appearing in nature and across mathematics.

**Why switch to base e:**

- **It is the default in code.** `math.log` in Python, `Math.log` in JavaScript and `log` in C, Java and NumPy all mean ln. Base 10 needs a separate function, such as `math.log10`.
- **Nothing important changes.** As shown below, switching base only multiplies every logarithm by the same constant. The shape of the graph, the laws in A.2, and which of two numbers has the larger log all stay the same.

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

### A.4 Multiplying probabilities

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

### A.5 A simple example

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

## References

In the text, \[n\] refers to entry n below. Entries are listed alphabetically. Entries without a link are papers whose details were confirmed through citing papers, but which have no open copy linked here.

&#91;1\] Amati, G. (2018). BM25. In L. Liu & M. T. Özsu (Eds.), *Encyclopedia of Database Systems*. Springer. [link](https://rd.springer.com/referenceworkentry/10.1007/978-1-4614-8265-9_921)

&#91;2\] Apache Lucene. *BM25Similarity* (API documentation, Lucene 10.4.0). [link](https://lucene.apache.org/core/10_4_0/core/org/apache/lucene/search/similarities/BM25Similarity.html)

&#91;3\] Elastic. *Practical BM25 – Part 1: How shards affect relevance scoring in Elasticsearch* (blog). [link](https://www.elastic.co/blog/practical-bm25-part-1-how-shards-affect-relevance-scoring-in-elasticsearch)

&#91;4\] Harter, S. P. (1975). A probabilistic approach to automatic keyword indexing. *Journal of the American Society for Information Science*, 26, 197–206 and 280–289.

&#91;5\] Lv, Y., & Zhai, C. (2011). Lower-bounding term frequency normalization. *CIKM 2011*, 7–16. [doi](https://doi.org/10.1145/2063576.2063584)

&#91;6\] Lv, Y., & Zhai, C. (2011). When documents are very long, BM25 fails! *SIGIR 2011*, 1103–1104.

&#91;7\] Porter, M. F. (1980). An algorithm for suffix stripping. *Program*, 14(3), 130–137. [doi](https://doi.org/10.1108/eb046814)

&#91;8\] Robertson, S. E. (1977). The probability ranking principle in IR. *Journal of Documentation*, 33(4), 294–304. [doi](https://doi.org/10.1108/eb026647)

&#91;9\] Robertson, S. E. (1997). Overview of the Okapi projects. *Journal of Documentation*, 53(1), 3–7. [doi](https://doi.org/10.1108/EUM0000000007186)

&#91;10\] Robertson, S. E., & Spärck Jones, K. (1976). Relevance weighting of search terms. *Journal of the American Society for Information Science*, 27(3), 129–146. [doi](https://doi.org/10.1002/asi.4630270302)

&#91;11\] Robertson, S. E., & Walker, S. (1994). Some simple effective approximations to the 2-Poisson model for probabilistic weighted retrieval. *SIGIR 1994*, 232–241. [pdf](https://www.staff.city.ac.uk/~sbrp622/papers/robertson_walker_sigir94.pdf)

&#91;12\] Robertson, S. E., Walker, S., Jones, S., Hancock-Beaulieu, M., & Gatford, M. (1994). Okapi at TREC-3. *Proceedings of the Third Text REtrieval Conference (TREC-3)*, 109–126. [link](https://www.microsoft.com/en-us/research/publication/okapi-at-trec-3)

&#91;13\] Robertson, S., & Zaragoza, H. (2009). The probabilistic relevance framework: BM25 and beyond. *Foundations and Trends in Information Retrieval*, 3(4), 333–389. [pdf](https://staff.city.ac.uk/~sbrp622/papers/foundations_bm25_review.pdf) · [doi](https://doi.org/10.1561/1500000019)

&#91;14\] Robertson, S. E., Zaragoza, H., & Taylor, M. (2004). Simple BM25 extension to multiple weighted fields. *CIKM 2004*, 42–49. [doi](https://doi.org/10.1145/1031171.1031181)

&#91;15\] Thakur, N., Reimers, N., Rücklé, A., Srivastava, A., & Gurevych, I. (2021). BEIR: A heterogeneous benchmark for zero-shot evaluation of information retrieval models. *NeurIPS 2021 Datasets and Benchmarks Track*. [arXiv](https://arxiv.org/abs/2104.08663)
