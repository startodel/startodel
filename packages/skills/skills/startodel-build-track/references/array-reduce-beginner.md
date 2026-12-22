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
      "markdown": "You scan a loaf for 3 coins, then a bag of apples for 5. The checkout shows 3, then 8. Now you scan a carton of milk. Should the checkout add its price to 5 or to 8? Explain which number still includes the loaf."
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
      "explanation": "Run the receipt as written. Add milk for 2 coins by changing `[3, 5]` to `[3, 5, 2]` and run it again.",
      "notes": [
        {
          "line": 1,
          "text": "The prices follow the order on the receipt."
        },
        {
          "from": 2,
          "to": 3,
          "text": "Start with the zero on the last line. The first visit adds 3 to zero. The second adds 5 to the amount carried over, giving 8."
        },
        {
          "from": 4,
          "to": 5,
          "text": "Each visit prints the running total and returns it as the next starting amount. The two lines show `3` and `8`."
        }
      ]
    },
    {
      "type": "theory",
      "title": "Name the carried value",
      "markdown": "Adding 2 to 5 gives 7. That would leave the loaf off your bill. Adding 2 to 8 gives 10 and counts all three items.\n\nThe **accumulator** is the value carried from one item to the next. Here it starts at the zero on the last line. Each time `reduce` takes a price, it passes the previous sum into the function as `soFar`. The function returns the new sum, ready for the next price. Printing the sum lets you watch. Returning it is what carries it forward."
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
