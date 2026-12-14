# Results Reporting

Use for the Results section, statistics write-up, tables, figures, and scale
scores. Results answer "what did we find"; interpretation belongs in Discussion.

## Report the whole test, not just the P value

For each analysis give:

- the endpoint and the group or model being compared,
- the analysis population and N per group,
- the test or model name and what it assumes,
- the central estimate (mean difference, odds ratio, hazard ratio, correlation,
  coefficient),
- uncertainty (confidence or credible interval),
- the effect size in a field-readable unit,
- the exact P value (or "P < 0.001"), and degrees of freedom where relevant.

Never report "significant" as the finding. Report the estimate and its interval,
then say whether the interval excludes the null.

## Shapes by design

| Analysis | Report |
| :--- | :--- |
| Two-group continuous | Mean or median per group, spread, difference, CI, test |
| Multi-group | Group estimates, omnibus test, then the prespecified contrasts |
| Regression | Coefficient, CI, unit of the predictor, reference level, model terms |
| Logistic | Odds ratio, CI, absolute risk where it changes the reading |
| Survival | Hazard ratio, CI, Kaplan-Meier figure, at-risk counts, follow-up time |
| Mixed or repeated measures | Fixed effects, random structure, ICC or clustering, CI |
| Diagnostic accuracy | Sensitivity, specificity, predictive values with prevalence, AUC with CI |
| Prediction model | Discrimination, calibration, optimism correction, decision utility |
| Questionnaire scale | Named instrument, validated scoring, subscales, missing rule, reverse-coded items |
| Meta-analysis | Pooled estimate, CI, heterogeneity, model choice, funnel check |
| Qualitative | Theme, exemplar quote with location, coding approach |

## Descriptive first

Start with who was studied: flow counts, exclusions, baseline table, missingness.
Then primary outcome, then secondary outcomes in a prespecified order, then
exploratory analyses clearly labeled. Do not lead with the largest effect.

## Tables

- One purpose per table; the caption states it.
- Units in headers; denominators shown; no cell with two meanings.
- Round consistently; keep enough digits for the CI to be informative.
- Do not duplicate the same numbers in a table and a figure unless each adds
  something.
- Mark missing values explicitly and define the symbol.
- Every table is cited in order in the text.

## Figures

- Plot the data, not just summaries: show distributions or individual points when
  N allows.
- Show uncertainty (CI, error bars with a stated meaning, or distribution).
- Label axes with variables and units; use a colorblind-safe palette.
- Survival curves carry at-risk tables; forest plots carry weights and
  heterogeneity; flow diagrams follow the guideline for the design.
- Every panel is described in the caption and the text.

## Scales and questionnaires

Score exactly as the instrument was validated: item order, reverse coding,
missing-item rules, subscale membership, and transformations. Name the version.
Report internal consistency only in the population where it is meaningful, and
do not rename a subscale to something that sounds better.

## Pre-specification

Label each analysis as prespecified, post hoc, or exploratory. For post hoc work,
say so and treat the result as hypothesis-generating. Do not describe a
data-driven finding as if it had been planned.

## Missing data

State the amount, the pattern if inferable, the assumed mechanism, and the method
used. Report a complete-case and at least one sensitivity analysis when the
choice could change the conclusion. Never silently drop cases.

## Auditing the section

- [ ] Every number in the text exists in a table, figure, or analysis output.
- [ ] Every table and figure is cited and described.
- [ ] Denominators are explicit for every percentage.
- [ ] CIs and P values are compatible with the estimates and N.
- [ ] No causal verb for an association, and no clinical recommendation in
      Results.
- [ ] Prespecified and exploratory results are distinguishable.
- [ ] Rounding and units are consistent.

