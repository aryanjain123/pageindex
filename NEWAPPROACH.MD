A layout-aware parser does not care what the executives are saying about margins or capex. It only cares about typography, spatial arrangement, and repeating patterns.

Here is the step-by-step approach on how to build a layout-aware hierarchy specifically tailored to these types of documents.

Step 1: Identify the Visual "Anchors" (Parsing Logic)
To build the tree, your parser needs to look for visual and structural cues to create boundaries. In these specific PDFs, the algorithm should be programmed to detect the following anchors:

The Root Anchor (Document Metadata): The parser looks for the largest font sizes or the first isolated text blocks on page 1 or 2 to establish the root node.


Example: "HEG Ltd. Q3FY24 Earnings Conference Call" or "TCNS Clothing Company Limited Q4 FY'23 Earnings Conference Call".
+1

The Roster Anchor: The parser looks for capitalized lists usually preceded by words like "MANAGEMENT:" or "CHORUS CALL". This establishes who is in the room.


Example: "MANAGEMENT: MR. PARTH CHHAJER - WHOLE TIME DIRECTOR".

The Phase-Shift Anchor: Transcripts have two distinct phases: The Monologue (presentation) and the Dialogue (Q&A). The parser scans for the structural pivot sentence that always separates them.


Example: "We will now begin the question-and-answer session." or "With this, we are now open to questions.".
+1

The Turn-Taking Anchor: This is your most critical layout cue. During the Q&A, the parser uses Regular Expressions (Regex) to detect [Name]: or tabular speaker formats to break the text into specific conversational chunks.


Example: "Parikshit Kandpal:" followed by their question.

Step 2: Constructing the Layout-Aware JSON Tree
Once the parser identifies those anchors, it dynamically generates a hierarchical tree. If we run the layout-aware parser over the CSL Finance document, the resulting Page Index tree would look like this:


Node 0 (Root): CSL Finance Limited Q2 FY24 Earnings Conference Call 

Node 1: Introduction & Disclaimers

Trigger: Starts at the beginning, ends at the first management speaker.


Content: Moderator opening and Sayam Pokharna's safe harbor statement.

Node 2: Management Presentation


Trigger: Starts with the first management speaker ("Rohit Gupta:"), ends at the Phase-Shift Anchor.


Content: Rohit Gupta's business overview, touching on the 858 crores loan book and Q2 disbursements.
+1

Node 3: Q&A Session


Trigger: Starts directly after "We will now begin the question-and-answer session.".

Node 3.1: Interaction - Dhwanil Desai (Turtle Capital)


Trigger: Speaker name detected.


Content: Questions about the 1000 crore target  and Rohit Gupta's responses.

Node 3.2: Interaction - Sanjay Ladha (Bastion Research)


Trigger: Next distinct analyst name detected.


Content: Questions about the wholesale segment and Suvidha loans.

Node 4: Closing Remarks


Trigger: Final moderator instructions.

Step 3: Handling Layout Noise (Footers and Tables)
If you look closely at the extracted text provided, layout elements like headers and footers get mashed into the raw text if you aren't careful.


Example: "Page 10 of 15"  or repeating company headers.

A layout-aware parser maps the coordinates of the page. It is programmed to ignore the top 5% and bottom 5% of the page's bounding box so that page numbers and repetitive headers do not contaminate the semantic chunks inside your nodes.

Furthermore, some of these PDFs format the Q&A in tables (e.g., The following table: ). Your parser must recognize table bounding boxes, extract the left column as the "Speaker Node" and the right column as the "Content Node" to maintain the integrity of the conversation.

This tree structure drastically reduces the search space for an LLM. If a user asks, "What did Sanjay Ladha ask about Suvidha loans?", the system doesn't embed the whole document. It navigates to Node 0 -> Node 3 -> Node 3.2 and extracts the exact exchange.