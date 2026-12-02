// Set the serial speed to 9600 baud, which matches the Arduino code.
const BAUD_RATE = 9600;
// List the five paint colors in the order the joystick button cycles through them.
const COLORS = ["blue", "green", "red", "yellow", "black"];
// Set the height of the gray bar at the top that holds the swatches and buttons.
const BAR_HEIGHT = 60;
// Set the width and height of each color swatch.
const SWATCH_SIZE = 40;
// Ignore joystick readings within 80 of the center so the brush does not drift.
const DEAD_ZONE = 80;
// Set the fastest the joystick can move the brush, in pixels per frame.
const MAX_SPEED = 5;
// Set how fast the arrow keys move the brush, in pixels per frame.
const KEY_SPEED = 4;
// Set the thickness of the brush.
const BRUSH_SIZE = 12;

// Create variables for the serial port and the two buttons.
let port, connectBtn, clearBtn;
// Remember which color is selected, starting with blue.
let colorIndex = 0;
// Create variables for the brush position.
let brushX, brushY;
// Start the joystick's X reading at the middle of the 0 to 1023 range.
let joyX = 512;
// Start the joystick's Y reading at the middle of the 0 to 1023 range.
let joyY = 512;
// Start with no resting X value.
let centerX = null;
// Start with no resting Y value.
let centerY = null;
// Count the readings from the Arduino.
let readings = 0;
// Remember the last button value.
let lastButton = 0;
// Remember whether the brush was moving in the last frame.
let wasMoving = false;
// Remember whether the mouse was dragging in the last frame.
let wasDragging = false;

// Run this function once when the page loads.
function setup() {
  // Make the canvas fill the whole browser window.
  createCanvas(windowWidth, windowHeight);
  // Paint the canvas white.
  background(255);
  // Start the brush in the middle of the canvas horizontally.
  brushX = width / 2;
  // Start the brush in the middle of the canvas vertically.
  brushY = height / 2;

  // Create the serial port object.
  port = createSerial();
  // Get the list of ports this page has used before.
  let usedPorts = usedSerialPorts();
  // Check whether there is a port that was used before.
  if (usedPorts.length > 0) {
    // Reconnect to that port automatically.
    port.open(usedPorts[0], BAUD_RATE);
  }

  // Create the button that connects to the Arduino.
  connectBtn = createButton("Connect to Arduino");
  // Place the connect button 14 pixels from the top.
  connectBtn.position(0, 14);
  // Clear the left position.
  connectBtn.style("left", "auto");
  // Keep the button 10 pixels from the right edge of the window.
  connectBtn.style("right", "10px");
  // Connect or disconnect when the button is clicked.
  connectBtn.mouseClicked(toggleConnection);

  // Create the button that clears the canvas.
  clearBtn = createButton("Clear");
  // Place the clear button right after the five color swatches.
  clearBtn.position(COLORS.length * (SWATCH_SIZE + 10) + 20, 14);
  // Clear the canvas when the button is clicked.
  clearBtn.mouseClicked(clearCanvas);
}

// Repeat this function about 60 times per second.
function draw() {
  // Read the newest joystick values from the Arduino.
  readArduino();

  // Start with no horizontal movement this frame.
  let dx = 0;
  // Start with no vertical movement this frame.
  let dy = 0;

  // Check whether the joystick is tilted left or right past the dead zone.
  if (centerX != null && abs(joyX - centerX) > DEAD_ZONE) {
    // Turn the tilt into speed.
    dx = ((joyX - centerX) / 512) * MAX_SPEED;
  }
  // Check whether the joystick is tilted up or down past the dead zone.
  if (centerY != null && abs(joyY - centerY) > DEAD_ZONE) {
    // Turn the tilt into speed.
    dy = ((joyY - centerY) / 512) * MAX_SPEED;
  }

  // Move the brush left while the left arrow key is held.
  if (keyIsDown(LEFT_ARROW)) dx -= KEY_SPEED;
  // Move the brush right while the right arrow key is held.
  if (keyIsDown(RIGHT_ARROW)) dx += KEY_SPEED;
  // Move the brush up while the up arrow key is held.
  if (keyIsDown(UP_ARROW)) dy -= KEY_SPEED;
  // Move the brush down while the down arrow key is held.
  if (keyIsDown(DOWN_ARROW)) dy += KEY_SPEED;

  // Find the new X position and keep it inside the canvas.
  let newX = constrain(brushX + dx, 0, width);
  // Find the new Y position and keep it below the top bar.
  let newY = constrain(brushY + dy, BAR_HEIGHT, height);

  // Check whether the mouse is being dragged on the canvas.
  let dragging = mouseIsPressed && mouseY > BAR_HEIGHT;
  // Run this while the mouse is dragging.
  if (dragging) {
    // Check whether the drag just started.
    if (!wasDragging) {
      // Start the brush at the mouse's X position.
      brushX = mouseX;
      // Start the brush at the mouse's Y position.
      brushY = mouseY;
    }
    // Move the brush to the mouse's X position.
    newX = mouseX;
    // Move the brush to the mouse's Y position.
    newY = mouseY;
  }
  // Remember whether the mouse was dragging for the next frame.
  wasDragging = dragging;

  // Check whether the brush moved this frame.
  let moving = newX != brushX || newY != brushY;

  // Use the selected color for the paint.
  stroke(COLORS[colorIndex]);
  // Use the brush thickness.
  strokeWeight(BRUSH_SIZE);
  // Paint a line from the old position to the new position.
  line(brushX, brushY, newX, newY);
  // Save the new X position.
  brushX = newX;
  // Save the new Y position.
  brushY = newY;

  // Check whether the brush started or stopped moving.
  if (moving != wasMoving) {
    // Only send a message when the Arduino is connected.
    if (port.opened()) {
      // Send "1" to turn the LED on when moving, or "0" to turn it off when stopped.
      port.write(moving ? "1" : "0");
    }
    // Remember the moving state for the next frame.
    wasMoving = moving;
  }

  // Draw the top bar with the color swatches.
  drawBar();
}

// Read all the new lines from the Arduino.
function readArduino() {
  // Stop here if the Arduino is not connected.
  if (!port.opened()) return;

  // Read one line, which looks like "x,y,button".
  let str = port.readUntil("\n");
  // Keep going while there are lines to read.
  while (str.length > 0) {
    // Remove extra spaces and split the line at the commas.
    let arr = str.trim().split(",");
    // Check that the line has three numbers.
    if (arr.length == 3 && arr.every((v) => v != "" && !isNaN(v))) {
      // Use the A1 reading for left and right, because my joystick is turned sideways.
      joyX = Number(arr[1]);
      // Use the A0 reading for up and down, flipped so up moves the brush up.
      joyY = 1023 - Number(arr[0]);
      // Count this reading.
      readings++;
      // Check whether this is the 20th reading.
      if (readings == 20) {
        // Save the resting X value as the center.
        centerX = joyX;
        // Save the resting Y value as the center.
        centerY = joyY;
      }
      // Read the button value, which is 1 when pressed and 0 when not pressed.
      let button = Number(arr[2]);
      // Check whether the button was just pressed.
      if (button == 1 && lastButton == 0) {
        // Switch to the next color, going back to blue after black.
        colorIndex = (colorIndex + 1) % COLORS.length;
      }
      // Remember the button value for the next line.
      lastButton = button;
    }
    // Read the next line.
    str = port.readUntil("\n");
  }
}

// Draw the top bar with the color swatches.
function drawBar() {
  // Turn off the outline for the bar.
  noStroke();
  // Use light gray for the bar.
  fill(240);
  // Draw the bar across the top of the canvas.
  rect(0, 0, width, BAR_HEIGHT);

  // Repeat once for each color.
  for (let i = 0; i < COLORS.length; i++) {
    // Give the selected swatch a darker outline.
    stroke(i == colorIndex ? 120 : 200);
    // Give the selected swatch a thicker outline.
    strokeWeight(i == colorIndex ? 4 : 1);
    // Fill the swatch with its color.
    fill(COLORS[i]);
    // Draw the swatch, leaving 10 pixels between swatches.
    rect(10 + i * (SWATCH_SIZE + 10), 10, SWATCH_SIZE, SWATCH_SIZE);
  }

  // Change the button text when connected.
  connectBtn.html(port.opened() ? "Disconnect" : "Connect to Arduino");
}

// Run this function when the mouse is clicked.
function mousePressed() {
  // Repeat once for each color swatch.
  for (let i = 0; i < COLORS.length; i++) {
    // Find the left edge of this swatch.
    let x = 10 + i * (SWATCH_SIZE + 10);
    // Check whether the click is inside this swatch.
    if (mouseX > x && mouseX < x + SWATCH_SIZE && mouseY > 10 && mouseY < 10 + SWATCH_SIZE) {
      // Select this swatch's color.
      colorIndex = i;
    }
  }
}

// Run this function when a key is pressed.
function keyPressed() {
  // Check whether the key is a number from 1 to 5.
  if (key >= "1" && key <= "5") {
    // Select the matching color, where 1 is blue and 5 is black.
    colorIndex = Number(key) - 1;
  }
  // Check whether the key is "c".
  if (key == "c") {
    // Clear the canvas.
    clearCanvas();
  }
}

// Clear the canvas.
function clearCanvas() {
  // Paint the whole canvas white again.
  background(255);
}

// Connect to or disconnect from the Arduino.
function toggleConnection() {
  // Check whether the Arduino is not connected yet.
  if (!port.opened()) {
    // Reset the resting X value.
    centerX = null;
    // Reset the resting Y value.
    centerY = null;
    // Reset the reading count.
    readings = 0;
    // Open the connection, which asks the user to pick a port.
    port.open(BAUD_RATE);
  }
  // Run this when the Arduino is already connected.
  else {
    // Close the connection.
    port.close();
  }
}
