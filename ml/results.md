# Name matcher results

Test set: 100 hand-labelled name pairs (two labellers agreed on 60%, kappa 0.41; the 40 disagreements were resolved by a written rule).
Training data: 798 synthetic pairs from 132 Tamil names. Validation split used only to choose C=0.3.

| Method | Accuracy | Macro F1 |
|---|---|---|
| Exact match | 51% | 0.35 |
| Plain fuzzy match | 75% | 0.75 |
| Our model (logistic regression) | 95% | 0.94 |
| Gradient boosting (comparison) | 95% | 0.94 |

Different people wrongly called 'same' by our model: 0 of 44.

Confusion matrix (rows = true, columns = predicted; same / probably_same / different):

    [22, 5, 0]
    [0, 29, 0]
    [0, 0, 44]

Report:
```
               precision    recall  f1-score   support

         same       1.00      0.81      0.90        27
probably_same       0.85      1.00      0.92        29
    different       1.00      1.00      1.00        44

     accuracy                           0.95       100
    macro avg       0.95      0.94      0.94       100
 weighted avg       0.96      0.95      0.95       100

```

Mistakes on the test set:

- Lalitha T vs T. Lalita: true same, predicted probably_same
- Maheswari N vs N. Maheshwari: true same, predicted probably_same
- Karuppasamy G vs G. Karuppusamy: true same, predicted probably_same
- A. Sivasubramanian vs Sivasubramaniam A: true same, predicted probably_same
- Chellammal G vs G. Chellamal: true same, predicted probably_same