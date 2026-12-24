# Research by job

`seo_research` reads keyword, search result, competitor, backlink and AI answer data from DataForSEO or Ahrefs. Its description lists every action with its options and price. This file says which actions to combine for each job. The target can be a whole domain, a folder ending in / such as example.com/blog/, or one page. Numbers are the provider's estimates, so label them that way beside Search Console data.

## Keyword research

- keyword_metrics gives volume, difficulty and CPC for a list of searches. With a Search Console site as target and no keywords, it rates the site's own top queries and finds the ones with zero or unknown volume.
- keyword_ideas grows seed searches into more. With related true it finds other words for the same need and rival product names, and a * in a seed, such as "best * software", fills in the words.
- ranked_keywords lists the searches a site, folder or page ranks for. Set non_brand true for a competitor so its own brand searches don't fill the rows.
- Rank candidates by the goals in the business context first, then by volume times CPC.

## A content brief for a new page

1. Size the search and its variants with keyword_metrics.
2. Decide one page or several with serp_overlap. Variants that share most of their top 10 results belong on one page. With 11 to 1,000 keywords it groups them into clusters, one page each.
3. Read the results page with serp for the intent, the People Also Ask questions, the People also search for list and the sources the AI Overview cites.
4. Get the headings and word count of the top pages with outlines.
5. Ask the buyer's question with ai_answers and samples 3 to see what ChatGPT searches for and which pages the answers cite.
6. Find a free annotated example of the page type with `seo_lint` and example.

## Competitors

- competitors lists the sites that share the site's keywords, with the competitors in the business context first. With keywords instead of a target it finds the real rivals for a topic.
- top_pages lists a competitor's pages with the most estimated traffic.
- For a full review of a competitor, use `seo_report` with section teardown, which returns the research calls to make in order.

## Links

- backlinks lists the domains linking to a target. With anchors true it adds the link text, and with history true the last 24 months.
- link_gap lists the domains that link to two or more competitors and not to the site.
- With pages true, backlinks and link_gap return the linking pages instead, with the words around each link and a guess at the kind of page, such as listicle, review or directory. These are the link and listicle targets to pitch.
- mentions finds pages that mention the site or brand without linking to it, which are the easiest links to ask for.
- pages_by_backlinks with dead true finds a competitor's removed pages that still have links, whose linking sites may take a page of the site instead.
- Track each page the person pitches as a suggestion marked started, as `references/loop.md` describes. The weekly check says when it links to the site.

## AI answers

- ai_answers asks ChatGPT search, the Gemini app, Google AI Mode and Google AI Overviews the site's questions and says whether each answer cites or mentions the site and its competitors. Samples asks each question several times for a rate instead of one answer.
- For ChatGPT, retrieved says whether its searches returned a page of the site that the answer doesn't cite. For a page that was found and not cited, check its title matches the question, then improve its answer. When no page was in the list, check access and whether a page answers those searches first. The list can be incomplete, so never say ChatGPT can't find the site.
- A buyer's memory, instructions and location can change what they see in ChatGPT, so report the checks as a trend and a comparison with competitors, not as what every buyer sees.
- With up to 3 competitors and no keywords, it reads a database of AI answers instead and ranks the pages cited by buyer answers that mention a competitor. With counts true it counts the answers that cite the site and its competitors.
- ranked_keywords with ai_overview true lists the searches whose AI Overview cites the target, with the passage Google shows.
- After a check, `seo_report` with section cited-pages turns the citations into pages to get the site onto.

## Local search

- serp with a location shows the local pack with each business's rating and reviews.
- maps_grid runs one Google Maps search at each point of a grid around the business and shows where it ranks and who beats it.
- business_profile compares the business's Google Business Profile with up to 3 competitors and lists what to fix in order. The owner makes those edits at business.google.com.

## Whether Google indexed a page

index_check searches Google for one URL and exact phrases from it and labels it "indexed", "not found" or "unknown" with the evidence. Use it for pages outside the person's Search Console. For their own pages, `seo_page` gives Google's own index status.

## Costs

Each call uses the plan's usage or the person's own provider account. Results the tool says it is still waiting for can be read again with the same call at no cost. Tell the person before a call the tool gives a price for, and read `references/account.md` when a tool mentions usage or a limit.

On the person's own DataForSEO key, pass `label` with each call when they do the work for a client, such as `acme-uk`: it tags the DataForSEO tasks so they can split the spend by client. Use the label their notes or instructions give for that client, the same one every time, and never make one up.
