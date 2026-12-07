# TUK Library Catalogue
### A Koha-Inspired University Library OPAC Prototype

## 1. Project Overview

TUK Library Catalogue is a web-based library catalogue prototype developed to demonstrate and improve the way university students discover, search, access, and interact with library resources.

The project is inspired by the functionality and user-interface concepts of **Koha OPAC (Online Public Access Catalogue)**. It applies selected OPAC features within a prototype designed around the needs of a university library environment.

The system focuses on improving usability, navigation, accessibility, resource discovery, and the overall student experience.

**Note:** This is an independently developed academic prototype. It is not the official Koha software or an official deployment of Koha.

## 2. Project Objectives

- Provide an easy-to-use online library catalogue.
- Allow users to search and browse library resources.
- Present detailed bibliographic information about catalogue items.
- Support student registration and authentication.
- Allow students to manage their library activities.
- Provide access to available digital resources.
- Improve the usability and visual organisation of a university OPAC interface.

## 3. Main Features

### Catalogue and Resource Discovery
- Search for books and other library resources.
- Browse featured and recently added resources.
- View book covers and bibliographic details.
- Filter search results by resource type, author, year, subject, and location.
- View physical resource availability.

### Student Account Management
- Student registration and login.
- Profile viewing and editing.
- Password management.
- View borrowed resources.
- View borrowing history.
- Track reading progress.
- Save favourite resources.
- Manage reading bookmarks.

### Borrowing and Reviews
- Request available physical resources through the prototype's borrowing function.
- View borrowing information and due dates.
- Record book reviews and ratings.
- Return borrowed resources.

### Digital Resource Access
- Access supported digital resources.
- Open external digital resource links where available.
- Use the reading interface for supported digital content.
- View an appropriate availability message when digital access is unavailable.

### Reading Interface
- Adjust reading font size.
- Switch between light, sepia, and dark reading themes.
- Save bookmarks for supported reading content.
- Track reading progress where supported.

### Administration
- Manage catalogue records.
- Add, update, and remove catalogue items.
- View basic catalogue statistics.

## 4. Technologies Used

| Technology | Purpose |
|---|---|
| HTML5 | Webpage structure |
| CSS3 | Styling and responsive design |
| JavaScript | Frontend functionality |
| Node.js | Server-side runtime |
| Express.js | Backend API |
| SQLite | Database management |
| better-sqlite3 | Database connectivity |
| JWT | Authentication |
| bcrypt | Password hashing |

## 5. System Architecture

The application uses a client-server architecture.

- **Frontend:** HTML, CSS, and JavaScript provide the user interface.
- **Backend:** Node.js and Express.js handle application logic and API requests.
- **Database:** SQLite stores catalogue records, users, borrowing information, reviews, and other application data.
- **Authentication:** JWT-based authentication protects user-specific operations.

## 6. Installation and Setup

### Prerequisites

Install the following:

- Node.js
- npm (included with Node.js)
- Git

### Step 1: Clone the repository

```bash
git clone tuk-library-catalogue
```

### Step 2: Open the project directory

```bash
cd library-fullstack/server
```

### Step 3: Install dependencies

```bash
npm install
```

### Step 4: Configure environment variables

Create a `.env` file in the server directory and provide the environment variables required by the application.

Do not publish database credentials, JWT secrets, or other private configuration values.

### Step 5: Start the application

```bash
node server.js
```

### Step 6: Open the application

Visit:

```text
http://localhost:3000
```

## 7. Project Structure

```text
library-fullstack/
│
├── server/
│   ├── public/
│   │   ├── index.html
│   │   ├── results.html
│   │   ├── detail.html
│   │   ├── reader.html
│   │   ├── account.html
│   │   ├── admin.html
│   │   ├── login.html
│   │   ├── register.html
│   │   ├── app.js
│   │   └── styles.css
│   │
│   ├── server.js
│   ├── db.js
│   ├── auth.js
│   ├── package.json
│   └── .env
│
├── README.md
└── .gitignore
```

*The structure above represents the main application files. Additional files may exist in the project.*

## 8. Relationship with Koha OPAC

Koha is an open-source Integrated Library System that provides an Online Public Access Catalogue for library users.

This project uses Koha OPAC as a reference for understanding catalogue search, bibliographic records, resource availability, and user-facing library services.

The TUK Library Catalogue prototype independently implements selected features while introducing interface and usability improvements for a university library context.

## 9. Academic Project Information

**Project:** TUK Library Catalogue – A Koha-Inspired OPAC Prototype

**Institution:** Technical University of Kenya (TUK)

**Project Type:** Academic Prototype

## 10. Future Improvements

- Integration with a production library management system.
- Improved accessibility testing.
- More advanced catalogue search.
- Integration with verified digital library providers.
- Deployment to a production hosting environment.
- Further usability evaluation with actual library users.

## 11. Author

Developed as an academic project for the study and improvement of university library catalogue usability.

## 12. License

This project is an academic prototype developed for educational and demonstration purposes.