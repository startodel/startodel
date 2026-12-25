# Total a receipt with an array

For beginners who can read an array, add numbers and follow an arrow function. The previous Lesson listed the receipt items. Track Source: [ECMAScript, Array.prototype.reduce](https://tc39.es/ecma262/multipage/indexed-collections.html#sec-array.prototype.reduce).

```json
{
  "title": "What does the checkout remember?",
  "terms": [
    {
      "term": "accumulator",
      "definition": "The value carried from one item to the next while reducing the array."
    }
  ],
  "blocks": [
    {
      "type": "theory",
      "title": "Print the receipt total",
      "markdown": "You scan a loaf for 3 coins, then a bag of apples for 5. The checkout shows 3, then 8. Now you scan a carton of milk for 2 coins. Should the checkout add its price to 5 or to 8? Explain which number still includes the loaf."
    },
    {
      "type": "code",
      "runnable": true,
      "mode": "edit-code",
      "runtime": "node-26",
      "title": "receipt.mjs",
      "expectedOutput": "3\n8\n",
      "language": "js",
      "code": "const itemPrices = [3, 5];\nitemPrices.reduce((soFar, price) => {\n  const total = soFar + price;\n  console.log(total);\n  return total;\n}, 0);",
      "explanation": "To see which amount carries over, run the receipt, choose **Edit copy**, change `[3, 5]` to `[3, 5, 2]` and run it again.",
      "notes": [
        {
          "line": 1,
          "text": "The prices follow the order on the receipt."
        },
        {
          "from": 2,
          "to": 3,
          "text": "`soFar` starts at the zero supplied to `reduce`. The first visit adds 3 to zero. The second adds 5 to the amount carried over, giving 8."
        },
        {
          "from": 4,
          "to": 5,
          "text": "Each visit prints the running total and returns it as the next starting amount. The original prints `3` and `8`. With milk, a third total appears because the checkout adds 2 to 8, giving `10`."
        }
      ]
    },
    {
      "type": "theory",
      "title": "Name the carried value",
      "markdown": "If the checkout remembered only the apples, it would add 2 coins for the milk to 5 for the apples and charge you 7. That would leave out the loaf. The running total of 8 already includes both the loaf and the apples, so adding the milk brings the bill to 10.\n\nThat running total is an **accumulator**, a value carried from one item to the next. In JavaScript, `reduce` can start with zero and pass the accumulated sum and each new price to a function. The function returns their sum, which becomes the starting amount for the next item. Printing a total lets you see it. Returning it carries it forward."
    },
    {
      "type": "quiz",
      "questions": [
        {
          "prompt": "A checkout starts at zero and scans items priced 4, 6 and 3. What amount does the accumulator carry into the third addition?",
          "options": [
            {
              "text": "10 coins"
            },
            {
              "text": "6 coins",
              "feedback": "That is the second price. The carried sum also includes the first price."
            },
            {
              "text": "13 coins",
              "feedback": "That includes the third price already. The question asks what you have before adding it."
            }
          ],
          "correctIndex": 0,
          "explanation": "The first two prices add up to 10. That sum becomes the next starting amount.",
          "variants": [
            {
              "prompt": "A checkout starts at zero. Two items cost 4 and 6. The scanner is about to add a third item for 3. What is the sum so far?"
            }
          ]
        },
        {
          "prompt": "A checkout prints the new sum for each item. It starts at zero and now returns just the latest price instead of the sum. When can the printed amounts first go wrong for prices 3, 5 and 2?",
          "options": [
            {
              "text": "At the second item",
              "feedback": "The first price and the first sum both equal 3. Adding 5 still gives 8."
            },
            {
              "text": "At the third item"
            }
          ],
          "correctIndex": 1,
          "explanation": "After printing 8 the checkout carries only 5. The third amount is 7, leaving out the first item.",
          "variants": [
            {
              "prompt": "For prices 3, 5 and 2, the display shows each new sum. Starting at zero, the checkout carries forward only the last price. When will the first incorrect amount appear?"
            }
          ]
        }
      ]
    }
  ]
}
```
