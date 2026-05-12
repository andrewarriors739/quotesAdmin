import express from 'express';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import session from 'express-session';

// Creates the Express application so we can configure middleware and routes.
const app = express();

// Tells Express to use EJS as the view engine for rendering .ejs files.
app.set('view engine', 'ejs');

// Serves static files like style.css from the public folder.
app.use(express.static('public'));

// Lets Express read form data sent with method="POST".
app.use(express.urlencoded({ extended: true }));

// Creates a reusable MySQL connection pool instead of opening a new connection for every query.
const pool = mysql.createPool({
    host: "izm96dhhnwr2ieg0.cbetxkdyhwsb.us-east-1.rds.amazonaws.com",
    user: "llxog34wkoifo03e",
    password: "l9rjsy53pxkcvob5",
    database: "f4h7xzmqz65vtwor",
    connectionLimit: 10,
    waitForConnections: true
});

// Trusts the first proxy, which is useful if the app is deployed behind a hosting proxy.
app.set('trust proxy', 1);

// Sets up session support so the server can remember logged-in users.
app.use(session({
    secret: 'keyboard cat',
    resave: false,
    saveUninitialized: true
}));

// Middleware that protects routes by checking whether the user is logged in.
function isUserAuthenticated(req, res, next) {
    if (req.session.authenticated) {
        next();
    } else {
        res.redirect('/login');
    }
}

// Renders the login page.
app.get('/login', (req, res) => {
    res.render('login.ejs');
});

// Processes the login form and checks the submitted credentials against the admin table.
app.post('/loginProcess', async (req, res) => {
    let username = req.body.username;
    let password = req.body.password;

    // Looks up the admin by username.
    let sql = `SELECT *
               FROM admin
               WHERE username = ?`;
    const [rows] = await pool.query(sql, [username]);

    // Stores the hashed password only if the username exists in the database.
    let hashedPassword = '';
    if (rows.length > 0) {
        hashedPassword = rows[0].password;
    }

    // Compares the plain text password from the form with the hashed password from the database.
    const match = await bcrypt.compare(password, hashedPassword);

    if (match) {
        // Marks the user as authenticated and stores their full name in the session.
        req.session.authenticated = true;
        req.session.fullName = rows[0].firstName + ' ' + rows[0].lastName;
        res.redirect('/');
    } else {
        // Re-renders the login page with an error message if the credentials are wrong.
        let loginError = 'Wrong credentials! Try again.';
        res.render('login.ejs', { loginError });
    }
});

// Logs the user out by destroying the session, then redirects back to the login page.
app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

// Home page route, protected so only logged-in users can access it.
app.get('/', isUserAuthenticated, (req, res) => {
    res.render('home.ejs');
});

// Fetches all quotes and displays them on the quotes page.
app.get('/quotes', isUserAuthenticated, async (req, res) => {
    let sql = `SELECT quoteId, quote
               FROM quotes
               ORDER BY quote`;
    const [quotes] = await pool.query(sql);
    res.render('quotes.ejs', { quotes });
});

// Loads the update quote form with the selected quote's data plus author/category dropdown data.
app.get('/updateQuote', isUserAuthenticated, async (req, res) => {
    let quoteId = req.query.quoteId;

    // Gets the quote being edited.
    let sql = `SELECT *
               FROM quotes
               WHERE quoteId = ?`;
    const [quoteInfo] = await pool.query(sql, [quoteId]);

    // Gets all authors for the author dropdown.
    let sql2 = `SELECT authorId, firstName, lastName
                FROM authors
                ORDER BY lastName`;
    const [authorList] = await pool.query(sql2);

    // Gets all unique categories already used in the quotes table.
    let sql3 = `SELECT DISTINCT category
                FROM quotes
                ORDER BY category`;
    const [categoryList] = await pool.query(sql3);

    res.render('updateQuote.ejs', { quoteInfo, authorList, categoryList });
});

// Saves the updated quote information to the database.
app.post('/updateQuote', isUserAuthenticated, async (req, res) => {
    let quote = req.body.quote;
    let category = req.body.category;
    let authorId = req.body.authorId;
    let quoteId = req.body.quoteId;

    let sql = `UPDATE quotes
               SET quote = ?,
                   category = ?,
                   authorId = ?
               WHERE quoteId = ?`;

    let sqlParams = [quote, category, authorId, quoteId];
    await pool.query(sql, sqlParams);

    res.redirect('/quotes');
});

// Loads the add quote form and provides authors/categories for the dropdown menus.
app.get('/addQuote', isUserAuthenticated, async (req, res) => {
    let sql1 = `SELECT authorId, firstName, lastName
                FROM authors
                ORDER BY lastName`;
    const [authorList] = await pool.query(sql1);

    let sql2 = `SELECT DISTINCT category
                FROM quotes
                ORDER BY category`;
    const [categoryList] = await pool.query(sql2);

    res.render('addQuote.ejs', { authorList, categoryList });
});

// Inserts a brand-new quote into the database.
app.post('/addQuote', isUserAuthenticated, async (req, res) => {
    let quote = req.body.quote;
    let category = req.body.category;
    let authorId = req.body.authorId;

    let sql = `INSERT INTO quotes
               (quote, authorId, category)
               VALUES
               (?, ?, ?)`;

    let sqlParams = [quote, authorId, category];
    await pool.query(sql, sqlParams);

    res.redirect('/quotes');
});

// Loads a confirmation page before deleting a quote.
app.get('/deleteQuote', isUserAuthenticated, async (req, res) => {
    let quoteId = req.query.quoteId;

    let sql = `SELECT *
               FROM quotes
               WHERE quoteId = ?`;
    const [quoteInfo] = await pool.query(sql, [quoteId]);

    res.render('deleteQuote.ejs', { quoteInfo });
});

// Deletes the selected quote from the database.
app.post('/deleteQuote', isUserAuthenticated, async (req, res) => {
    let quoteId = req.body.quoteId;

    let sql = `DELETE FROM quotes
               WHERE quoteId = ?`;
    let sqlParams = [quoteId];

    await pool.query(sql, sqlParams);

    res.redirect('/quotes');
});

// Fetches all authors and displays them on the authors page.
app.get('/authors', isUserAuthenticated, async (req, res) => {
    let sql = `SELECT authorId, firstName, lastName
               FROM authors
               ORDER BY lastName`;
    const [authors] = await pool.query(sql);
    console.log(authors);
    res.render('authors.ejs', { authors });
});

// Loads the update author form with the selected author's current data.
app.get('/updateAuthor', isUserAuthenticated, async (req, res) => {
    let authorId = req.query.authorId;

    // Formats dob and dod as YYYY-MM-DD so the values work correctly in HTML date inputs.
    let sql = `SELECT *, DATE_FORMAT(dob, '%Y-%m-%d') ISOdob, DATE_FORMAT(dod, '%Y-%m-%d') ISOdod
               FROM authors
               WHERE authorId = ?`;
    const [authorInfo] = await pool.query(sql, [authorId]);

    res.render('updateAuthor.ejs', { authorInfo });
});

// Saves the updated author information to the database.
app.post('/updateAuthor', isUserAuthenticated, async (req, res) => {
    let firstName = req.body.firstName;
    let lastName = req.body.lastName;
    let dob = req.body.dob;
    let dod = req.body.dod;
    let sex = req.body.sex;
    let bio = req.body.bio;
    let profession = req.body.profession;
    let country = req.body.country;
    let portrait = req.body.portrait;
    let authorId = req.body.authorId;

    let sql = `UPDATE authors
               SET firstName = ?,
                   lastName = ?,
                   dob = ?,
                   dod = ?,
                   sex = ?,
                   biography = ?,
                   profession = ?,
                   country = ?,
                   portrait = ?
               WHERE authorId = ?`;

    let sqlParams = [firstName, lastName, dob, dod, sex, bio, profession, country, portrait, authorId];
    await pool.query(sql, sqlParams);

    res.redirect('/authors');
});

// Renders the blank add author form.
app.get('/addAuthor', isUserAuthenticated, (req, res) => {
    res.render('addAuthor.ejs');
});

// Inserts a new author into the database.
app.post('/addAuthor', isUserAuthenticated, async (req, res) => {
    let firstName = req.body.firstName;
    let lastName = req.body.lastName;
    let dob = req.body.dob;
    let dod = req.body.dod;
    let sex = req.body.sex;
    let bio = req.body.bio;
    let profession = req.body.profession;
    let country = req.body.country;
    let portrait = req.body.portrait;

    let sql = `INSERT INTO authors
               (firstName, lastName, dob, dod, sex, biography, profession, country, portrait)
               VALUES
               (?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    let sqlParams = [firstName, lastName, dob, dod, sex, bio, profession, country, portrait];
    await pool.query(sql, sqlParams);

    res.redirect('/authors');
});

// Loads a confirmation page before deleting an author.
app.get('/deleteAuthor', isUserAuthenticated, async (req, res) => {
    let authorId = req.query.authorId;

    let sql = `SELECT *
               FROM authors
               WHERE authorId = ?`;
    const [authorInfo] = await pool.query(sql, [authorId]);

    res.render('deleteAuthor.ejs', { authorInfo });
});

// Deletes the selected author from the database.
app.post('/deleteAuthor', isUserAuthenticated, async (req, res) => {
    let authorId = req.body.authorId;

    let sql = `DELETE FROM authors
               WHERE authorId = ?`;
    let sqlParams = [authorId];
    await pool.query(sql, sqlParams);

    res.redirect('/authors');
});

// Quick database test route that checks whether MySQL is responding.
app.get("/dbTest", async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT CURDATE()");
        res.send(rows);
    } catch (err) {
        console.error("Database error:", err);
        res.status(500).send("Database error!");
    }
}); // dbTest

// Starts the Express server on port 3000.
app.listen(3000, () => {
    console.log("Express server running");
});