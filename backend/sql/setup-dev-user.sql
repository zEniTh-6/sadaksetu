-- Run once as SYSTEM, connected to XEPDB1 and not to the root container.
-- Enter the same names and passwords as in backend/.env.
-- Passwords must not contain a double quote.

SET VERIFY OFF
WHENEVER SQLERROR EXIT FAILURE

ACCEPT app_user CHAR PROMPT 'DB_USER: '
ACCEPT app_password CHAR PROMPT 'DB_PASSWORD: ' HIDE
ACCEPT test_user CHAR PROMPT 'DB_TEST_USER: '
ACCEPT test_password CHAR PROMPT 'DB_TEST_PASSWORD: ' HIDE

CREATE USER &app_user IDENTIFIED BY "&app_password"
  DEFAULT TABLESPACE users QUOTA 4G ON users;

CREATE USER &test_user IDENTIFIED BY "&test_password"
  DEFAULT TABLESPACE users QUOTA 1G ON users;

-- CREATE SEQUENCE is needed for identity columns.
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE TO &app_user;
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE TO &test_user;

EXIT
