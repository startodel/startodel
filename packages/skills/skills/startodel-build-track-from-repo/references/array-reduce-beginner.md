# Total a receipt with an array

For beginners who can read an array, add numbers and follow an arrow function. The previous Lesson listed the receipt items. Track Source: [ECMAScript, Array.prototype.reduce](https://tc39.es/ecma262/multipage/indexed-collections.html#sec-array.prototype.reduce).

```json
{
  "title": "Total a two-item receipt",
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
      "markdown": "You can already list the prices on a receipt. The checkout needs one number to print underneath them. Your two items cost 3 and 5 coins. Imagine scanning them one at a time. By the time you scan the second item, how can the checkout still account for the first?"
    },
    {
      "type": "theory",
      "title": "Think like the cashier",
      "markdown": "Start with zero on a slip of paper and cover the second price with your hand. What amount would you write on the slip after the first item? Uncover the second price. Which two numbers would you add now to get the amount the customer owes?"
    },
    {
      "type": "code",
      "runnable": true,
      "runtime": "node-26",
      "title": "receipt.mjs",
      "language": "js",
      "code": "const itemPrices = [3, 5];\nconst amountDue = itemPrices.reduce((soFar, price) => soFar + price, 0);\nconsole.log(amountDue);",
      "explanation": "Follow the amount the cashier carries between items.",
      "notes": [
        {
          "line": 1,
          "text": "The prices follow the order on the receipt."
        },
        {
          "line": 2,
          "text": "Start with the zero at the far right. On the first visit, `soFar` is 0 and `price` is 3. Their sum becomes the next `soFar`. Adding the next price, 5, gives 8. With no more items, `reduce` returns that final sum."
        },
        {
          "line": 3,
          "text": "The receipt prints `8`. Check the additions on paper by crossing off each price as you add it."
        }
      ]
    },
    {
      "type": "theory",
      "title": "Name the carried value",
      "markdown": "The **accumulator** is the value you carry from one item to the next. On this receipt it is the running total. Look at the second addition. The 5 comes from the next price on the receipt. The 3 comes from the result you wrote down after scanning the first item."
    },
    {
      "type": "quiz",
      "questions": [
        {
          "prompt": "The receipt lists prices of 3 and 5 coins. Starting from zero, what amount carries into the second addition?",
          "options": [
            {
              "text": "3 coins",
              "feedback": "Yes. The first addition has already counted the 3 coins."
            },
            {
              "text": "5 coins",
              "feedback": "That is the next price to add to the carried amount."
            }
          ],
          "correctIndex": 0,
          "explanation": "After the first item the running amount is 3."
        },
        {
          "prompt": "After both receipt items have been counted, which value is the receipt total?",
          "options": [
            {
              "text": "The last item price, 5",
              "feedback": "That leaves out the first item."
            },
            {
              "text": "The last sum, 8",
              "feedback": "Yes. The sum includes both prices."
            }
          ],
          "correctIndex": 1,
          "explanation": "The value from the final addition is the result."
        }
      ]
    },
    {
      "type": "callout",
      "title": "Try it today",
      "variant": "tip",
      "markdown": "Write a row per item with three columns: amount before, item price and amount after. A mistake in the total first shows up in one of those rows."
    },
    {
      "type": "theory",
      "title": "Check your result",
      "markdown": "- The starting amount on the receipt is 0.\n- The amount after the first item is 3.\n- The printed total equals the last amount, 8.\n\nIn the next Lesson you will total a receipt with no items."
    }
  ]
}
```
